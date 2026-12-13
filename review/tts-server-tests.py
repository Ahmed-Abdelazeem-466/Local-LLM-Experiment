#!/usr/bin/env python3
"""Host integration tests for multimodel/TtsServer.java mock mode.

The tests compile the existing Java API sources into a temporary directory and
run only the loopback mock server. They do not load JNI, deploy to Android, or
modify project files.
"""

from __future__ import annotations

import http.client
import os
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "multimodel"
MAIN_CLASS = "com.k2fsa.sherpa.onnx.TtsServer"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def request_raw(port: int, payload: bytes, timeout: float = 5.0) -> tuple[int, dict[str, str], bytes]:
    with socket.create_connection(("127.0.0.1", port), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(payload)
        chunks = []
        while True:
            try:
                chunk = sock.recv(65536)
            except socket.timeout:
                break
            if not chunk:
                break
            chunks.append(chunk)
    raw = b"".join(chunks)
    head, _, body = raw.partition(b"\r\n\r\n")
    lines = head.decode("iso-8859-1").split("\r\n")
    if not lines or len(lines[0].split()) < 2:
        raise AssertionError(f"invalid HTTP response: {raw[:200]!r}")
    status = int(lines[0].split()[1])
    headers = {}
    for line in lines[1:]:
        if ":" in line:
            name, value = line.split(":", 1)
            headers[name.lower()] = value.strip()
    return status, headers, body


def post_text(port: int, text: str, timeout: float = 8.0):
    encoded = text.encode("utf-8")
    return request_raw(
        port,
        b"POST /tts HTTP/1.1\r\n"
        + f"Host: 127.0.0.1:{port}\r\n".encode()
        + b"Content-Type: text/plain; charset=utf-8\r\n"
        + f"Content-Length: {len(encoded)}\r\nConnection: close\r\n\r\n".encode()
        + encoded,
        timeout,
    )


class TtsServerIntegrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tempdir = tempfile.TemporaryDirectory(prefix="tts-server-test-")
        cls.classes = Path(cls.tempdir.name) / "classes"
        cls.classes.mkdir()
        sources = sorted(SOURCE_DIR.glob("*.java"))
        if not sources:
            raise AssertionError(f"no Java sources found in {SOURCE_DIR}")
        compile_process = subprocess.run(
            ["javac", "--release", "11", "-d", str(cls.classes)]
            + [str(path) for path in sources],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if compile_process.returncode:
            raise AssertionError(
                "javac failed:\n" + compile_process.stdout + compile_process.stderr
            )

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, "tempdir"):
            cls.tempdir.cleanup()

    def setUp(self):
        self.port = free_port()
        self.server = subprocess.Popen(
            [
                "java",
                "-cp",
                str(self.classes),
                MAIN_CLASS,
                "/unused-model-path",
                str(self.port),
                "--mock",
                "--mock-delay-ms=1400",
                "--synth-queue=2",
            ],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        self.addCleanup(self.server.stdout.close)
        self.addCleanup(self.server.stderr.close)
        deadline = time.monotonic() + 8.0
        while time.monotonic() < deadline:
            if self.server.poll() is not None:
                stdout, stderr = self.server.communicate(timeout=1)
                raise AssertionError(f"server exited early:\n{stdout}\n{stderr}")
            try:
                status, _, _ = request_raw(
                    self.port,
                    f"GET /health HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n".encode(),
                    timeout=0.25,
                )
                if status == 200:
                    return
            except (ConnectionRefusedError, socket.timeout, OSError):
                time.sleep(0.05)
        self.tearDown()
        self.fail("mock TTS server did not become ready")

    def tearDown(self):
        if getattr(self, "server", None) is not None and self.server.poll() is None:
            self.server.terminate()
            try:
                self.server.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.server.kill()
                self.server.wait(timeout=3)

    def test_health_stays_responsive_during_slow_post_and_post_returns_wav(self):
        result = {}

        def synthesize():
            result["response"] = post_text(self.port, "hello from the mock server")

        worker = threading.Thread(target=synthesize)
        worker.start()
        time.sleep(0.15)
        started = time.monotonic()
        health_status, health_headers, health_body = request_raw(
            self.port,
            f"GET /health HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n".encode(),
            timeout=2.0,
        )
        elapsed = time.monotonic() - started
        worker.join(timeout=5)
        self.assertFalse(worker.is_alive(), "slow synthesis request did not finish")
        self.assertEqual(health_status, 200)
        self.assertEqual(health_headers.get("content-type"), "application/json")
        self.assertIn(b'"status":"ok"', health_body)
        self.assertLess(elapsed, 0.8, "health was blocked behind synthesis")
        status, headers, wav = result["response"]
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("content-type"), "audio/wav")
        self.assertTrue(wav.startswith(b"RIFF"))
        self.assertEqual(wav[8:12], b"WAVE")
        self.assertGreater(len(wav), 44)

    def test_browser_cors_origin_with_port_and_implicit_utf8(self):
        origin = "http://127.0.0.1:8080"
        payload = ("POST /tts HTTP/1.1\r\nHost: localhost\r\n"
                   f"Origin: {origin}\r\nContent-Type: text/plain\r\n"
                   "Content-Length: 5\r\nConnection: close\r\n\r\nhello").encode()
        status, headers, body = request_raw(self.port, payload)
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("access-control-allow-origin"), origin)
        self.assertTrue(body.startswith(b"RIFF"))
        for bad in ("http://example.com:8080", "http://127.0.0.1.evil:8080"):
            status, headers, _ = request_raw(self.port,
                ("OPTIONS /tts HTTP/1.1\r\nHost: localhost\r\n"
                 f"Origin: {bad}\r\nConnection: close\r\n\r\n").encode())
            self.assertEqual(status, 403)
            self.assertNotIn("access-control-allow-origin", headers)

    def test_rejects_bad_methods_and_request_limits(self):
        status, headers, _ = request_raw(
            self.port,
            f"PUT /tts HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".encode(),
        )
        self.assertEqual(status, 405)
        self.assertIn("GET", headers.get("allow", ""))

        oversized = b"x" * 2049
        status, _, _ = request_raw(
            self.port,
            b"POST /tts HTTP/1.1\r\n"
            + f"Host: 127.0.0.1:{self.port}\r\n".encode()
            + b"Content-Type: text/plain; charset=utf-8\r\n"
            + f"Content-Length: {len(oversized)}\r\nConnection: close\r\n\r\n".encode()
            + oversized,
        )
        self.assertEqual(status, 413)

        status, _, _ = request_raw(
            self.port,
            f"POST /tts HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Length: 2\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{{}}".encode(),
        )
        self.assertEqual(status, 415)

        too_long_target = b"a" * 2100
        status, _, _ = request_raw(
            self.port,
            b"GET /" + too_long_target + b" HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n",
        )
        self.assertIn(status, (431, 414))

    def test_returns_429_when_synthesis_queue_is_full(self):
        responses = []
        errors = []
        barrier = threading.Barrier(6)

        def submit_request(index: int):
            try:
                barrier.wait(timeout=2)
                responses.append(post_text(self.port, f"overload-{index}", timeout=8.0))
            except Exception as exc:  # Report below with the other assertions.
                errors.append(exc)

        threads = [threading.Thread(target=submit_request, args=(i,)) for i in range(6)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=10)
        self.assertFalse(errors, errors)
        self.assertEqual(len(responses), 6)
        statuses = [response[0] for response in responses]
        self.assertIn(429, statuses, f"expected overload rejection, got {statuses}")
        self.assertIn(200, statuses, f"expected accepted synthesis, got {statuses}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
