"""Regression tests for owned download tooling; all transfers use a local HTTP fixture."""
from __future__ import annotations

import hashlib
import http.server
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.download_asset import DownloadError, HashMismatch, download  # noqa: E402


PAYLOAD = b"safe-download-fixture-" * 8192
DIGEST = hashlib.sha256(PAYLOAD).hexdigest()


class FixtureState:
    def __init__(self) -> None:
        self.counts: dict[str, int] = {}

    def count(self, route: str) -> int:
        self.counts[route] = self.counts.get(route, 0) + 1
        return self.counts[route]


class FixtureHandler(http.server.BaseHTTPRequestHandler):
    state: FixtureState

    def log_message(self, *_args: object) -> None:
        pass

    def do_GET(self) -> None:  # noqa: N802
        route = urlparse(self.path).path.strip("/")
        request_number = self.state.count(route)
        requested = self.headers.get("Range")
        if route in ("ignored-range", "no-length"):
            self.send_response(200)
            if route != "no-length":
                self.send_header("Content-Length", str(len(PAYLOAD)))
            self.end_headers()
            self.wfile.write(PAYLOAD)
            return
        if route == "wrong-content-range":
            if not requested:
                self.send_response(200)
                self.send_header("Content-Length", str(len(PAYLOAD)))
                self.end_headers()
                self.wfile.write(PAYLOAD)
                return
            start = int(requested.split("=")[1].split("-")[0])
            wrong_start = start + 1
            body = PAYLOAD[wrong_start:]
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {wrong_start}-{len(PAYLOAD)-1}/{len(PAYLOAD)}")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if route == "interrupted" and request_number == 1 and not requested:
            self.send_response(200)
            self.send_header("Content-Length", str(len(PAYLOAD)))
            self.end_headers()
            self.wfile.write(PAYLOAD[: len(PAYLOAD) // 2])
            self.wfile.flush()
            self.connection.shutdown(1)
            return

        if requested:
            start = int(requested.split("=")[1].split("-")[0])
            body = PAYLOAD[start:]
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{len(PAYLOAD)-1}/{len(PAYLOAD)}")
            self.send_header("Content-Length", str(len(body)))
        else:
            body = PAYLOAD
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class DownloadToolingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.state = FixtureState()
        FixtureHandler.state = cls.state
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)

    def test_refuses_missing_pin(self) -> None:
        with self.assertRaises(DownloadError):
            download(self.base_url + "/plain", self.base / "missing-pin.bin")

    def test_lengthless_response_finishes_and_verifies(self) -> None:
        destination = self.base / "lengthless.bin"
        download(self.base_url + "/no-length", destination, expected_sha256=DIGEST)
        self.assertEqual(destination.read_bytes(), PAYLOAD)

    def test_already_complete_requires_hash_but_makes_no_request(self) -> None:
        destination = self.base / "complete.bin"
        destination.write_bytes(PAYLOAD)
        before = self.state.counts.get("already-complete", 0)
        download(self.base_url + "/already-complete", destination, expected_sha256=DIGEST)
        self.assertEqual(self.state.counts.get("already-complete", 0), before)

    def test_ignored_range_restarts_from_zero(self) -> None:
        destination = self.base / "ignored.bin"
        Path(str(destination) + ".part").write_bytes(PAYLOAD[:100])
        result = download(self.base_url + "/ignored-range", destination, expected_sha256=DIGEST)
        self.assertEqual(result, destination)
        self.assertEqual(destination.read_bytes(), PAYLOAD)
        self.assertFalse(Path(str(destination) + ".part").exists())

    def test_interrupted_transfer_resumes_and_verifies(self) -> None:
        destination = self.base / "interrupted.bin"
        download(self.base_url + "/interrupted", destination, expected_sha256=DIGEST, retries=3)
        self.assertEqual(destination.read_bytes(), PAYLOAD)
        self.assertGreaterEqual(self.state.counts["interrupted"], 2)

    def test_wrong_content_range_fails_closed(self) -> None:
        destination = self.base / "wrong-range.bin"
        part = Path(str(destination) + ".part")
        part.write_bytes(PAYLOAD[:100])
        with self.assertRaises(DownloadError):
            download(self.base_url + "/wrong-content-range", destination, expected_sha256=DIGEST, retries=2)
        self.assertFalse(destination.exists())
        self.assertEqual(part.read_bytes(), PAYLOAD[:100])

    def test_hash_mismatch_removes_untrusted_part(self) -> None:
        destination = self.base / "mismatch.bin"
        with self.assertRaises(HashMismatch):
            download(self.base_url + "/hash-mismatch", destination, expected_sha256="0" * 64)
        self.assertFalse(destination.exists())
        self.assertFalse(Path(str(destination) + ".part").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
