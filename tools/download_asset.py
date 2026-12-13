"""Safe sequential, resumable downloads for project assets.

The helper deliberately refuses to download without a pinned SHA-256 supplied by
an explicit argument or an explicitly supplied trusted metadata URL. Partial data
is kept beside the destination as ``<destination>.part`` and is never treated as
complete based on length alone.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional

_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_CONTENT_RANGE_RE = re.compile(r"^bytes\s+(\d+)-(\d+)/(\d+|\*)$", re.I)


class DownloadError(RuntimeError):
    """Raised when a download cannot be safely completed."""


class HashMismatch(DownloadError):
    """Raised when the downloaded bytes do not match the pinned digest."""


def sha256_file(path: os.PathLike[str] | str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _validate_sha256(value: str) -> str:
    value = value.strip().lower()
    if not _SHA256_RE.fullmatch(value):
        raise DownloadError("expected SHA-256 must be exactly 64 hexadecimal characters")
    return value


def _sha256_from_metadata(url: str, timeout: float) -> str:
    request = urllib.request.Request(url, headers={"Accept": "text/plain"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            text = response.read(128 * 1024).decode("ascii", "strict")
    except Exception as exc:
        raise DownloadError(f"could not read trusted SHA-256 metadata: {url}: {exc}") from exc
    matches = re.findall(r"(?i)(?<![0-9a-f])([0-9a-f]{64})(?![0-9a-f])", text)
    if len(matches) != 1:
        raise DownloadError("trusted metadata must contain exactly one SHA-256 digest")
    return _validate_sha256(matches[0])


def _parse_content_range(value: Optional[str]) -> tuple[int, int, Optional[int]]:
    match = _CONTENT_RANGE_RE.fullmatch((value or "").strip())
    if not match:
        raise DownloadError(f"invalid or missing Content-Range on 206 response: {value!r}")
    start, end, total = int(match.group(1)), int(match.group(2)), match.group(3)
    if end < start:
        raise DownloadError(f"invalid Content-Range bounds: {value!r}")
    return start, end, None if total == "*" else int(total)


def _unlink(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def _download_attempt(url: str, part: Path, timeout: float, chunk_size: int) -> None:
    offset = part.stat().st_size if part.exists() else 0
    headers = {"Range": f"bytes={offset}-"} if offset else {}
    request = urllib.request.Request(url, headers=headers)
    try:
        response = urllib.request.urlopen(request, timeout=timeout)
    except urllib.error.HTTPError as exc:
        if exc.code == 416 and offset:
            # A complete-looking .part still needs a hash check by the caller.
            content_range = exc.headers.get("Content-Range", "")
            match = re.fullmatch(r"bytes\s+\*/(\d+)", content_range.strip(), re.I)
            if match and int(match.group(1)) == offset:
                return
        raise

    with response:
        status = getattr(response, "status", response.getcode())
        content_length = response.headers.get("Content-Length")
        declared_length = int(content_length) if content_length and content_length.isdigit() else None
        total_size: Optional[int] = None

        if status == 206:
            start, end, total_size = _parse_content_range(response.headers.get("Content-Range"))
            if start != offset:
                raise DownloadError(
                    f"server returned Content-Range starting at {start}, expected {offset}"
                )
            expected_body = end - start + 1
            if declared_length is not None and declared_length != expected_body:
                raise DownloadError(
                    f"206 Content-Length {declared_length} disagrees with Content-Range {expected_body}"
                )
            mode = "ab"
            expected_body = expected_body
        elif status == 200:
            # A server that ignores Range must replace the partial file, never append
            # the full response to it.
            mode = "wb"
            offset = 0
            total_size = declared_length
            expected_body = declared_length
        else:
            raise DownloadError(f"unexpected HTTP status {status}")

        received = 0
        with open(part, mode) as output:
            while expected_body is None or received < expected_body:
                read_size = chunk_size if expected_body is None else min(chunk_size, expected_body - received)
                chunk = response.read(read_size)
                if not chunk:
                    if expected_body is None:
                        break
                    raise DownloadError(
                        f"premature EOF after {received} bytes"
                        + (f", expected {expected_body}" if expected_body is not None else "")
                    )
                output.write(chunk)
                received += len(chunk)
            output.flush()
            os.fsync(output.fileno())

        if expected_body is not None and received != expected_body:
            raise DownloadError(f"received {received} bytes, expected {expected_body}")
        if total_size is not None and part.stat().st_size != total_size:
            raise DownloadError(
                f"partial file is {part.stat().st_size} bytes, expected {total_size}"
            )


def download(
    url: str,
    destination: os.PathLike[str] | str,
    *,
    expected_sha256: Optional[str] = None,
    sha256_url: Optional[str] = None,
    timeout: float = 60.0,
    retries: int = 3,
    chunk_size: int = 1024 * 1024,
) -> Path:
    """Download *url* to *destination*, returning the verified destination path.

    ``expected_sha256`` wins when both forms are supplied. ``sha256_url`` is not
    guessed or appended automatically; callers must explicitly identify trusted
    metadata. Existing destination files are accepted only after full hash
    verification. A failed transfer leaves only a resumable ``.part`` file.
    """
    if expected_sha256 is None and sha256_url is None:
        raise DownloadError("refusing unpinned download: provide expected_sha256 or sha256_url")
    expected = _validate_sha256(expected_sha256) if expected_sha256 else _sha256_from_metadata(sha256_url, timeout)  # type: ignore[arg-type]
    if retries < 1:
        raise ValueError("retries must be at least 1")
    if chunk_size < 1:
        raise ValueError("chunk_size must be positive")

    destination_path = Path(destination)
    destination_path.parent.mkdir(parents=True, exist_ok=True)
    part = Path(str(destination_path) + ".part")

    if destination_path.is_file() and sha256_file(destination_path) == expected:
        return destination_path

    last_error: Optional[Exception] = None
    for attempt in range(1, retries + 1):
        try:
            _download_attempt(url, part, timeout, chunk_size)
            if not part.is_file():
                raise DownloadError("download returned no file")
            actual = sha256_file(part)
            if actual != expected:
                _unlink(part)
                raise HashMismatch(
                    f"SHA-256 mismatch for {url}: expected {expected}, got {actual}"
                )
            os.replace(part, destination_path)
            return destination_path
        except HashMismatch:
            raise
        except Exception as exc:
            last_error = exc
            if attempt < retries:
                time.sleep(min(0.25 * attempt, 1.0))

    raise DownloadError(f"download failed after {retries} attempts: {url}: {last_error}") from last_error


def _main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("destination", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--sha256")
    group.add_argument("--sha256-url")
    parser.add_argument("--timeout", type=float, default=60.0)
    parser.add_argument("--retries", type=int, default=3)
    args = parser.parse_args()
    try:
        result = download(
            args.url,
            args.destination,
            expected_sha256=args.sha256,
            sha256_url=args.sha256_url,
            timeout=args.timeout,
            retries=args.retries,
        )
    except DownloadError as exc:
        parser.error(str(exc))
    print(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
