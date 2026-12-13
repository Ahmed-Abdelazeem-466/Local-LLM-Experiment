# Downloader and phone tooling change notes

## Shared downloader

`tools/download_asset.py` exposes `download(url, destination, *, expected_sha256=None, sha256_url=None, timeout=60.0, retries=3, chunk_size=1048576)` and `sha256_file(path)`. It refuses to start without an explicit expected SHA-256 or an explicitly supplied trusted metadata URL; it never guesses a `.sha256` URL. The expected digest must be exactly 64 hexadecimal characters. Existing destinations are accepted only after a full digest check.

Transfers are sequential and resumable through `<destination>.part`. A resumed request is accepted only for HTTP 206 with a `Content-Range` whose start equals the current `.part` length and whose length agrees with `Content-Length` when present. If a server ignores Range and returns 200, the helper truncates/replaces the `.part` rather than appending a full response. Premature EOF leaves the partial bytes for retry. A preallocated or length-complete `.part` is never accepted without hashing. A verified `.part` is atomically promoted with `os.replace`.

The CLI is `python tools/download_asset.py URL DESTINATION (--sha256 DIGEST | --sha256-url URL) [--timeout N] [--retries N]`.

## Downloader entry points

`multimodel/download_multimodel.py`, `models/fast_dl.py`, and `models/download_models.py` do no network work on import. Each has a guarded `main()`, derives paths from `__file__`, and accepts a relative destination override through `MULTIMODEL_DIR` or `MODEL_DIR`. Hashes are read only from the JSON object named by `DOWNLOAD_SHA256_MANIFEST`; missing entries intentionally fail closed. No hash values were invented or embedded.

`multimodel/download_multimodel.py` retains safe tar extraction and writes an extraction marker only after successful extraction. Archive links and path traversal are rejected.

## Phone tool

`tools/phone.ps1` accepts `-Action Deploy|Start|Stop|Status`, `-AdbPath` (default `adb`), `-AdbPort` (default `5038`), optional `-Serial`, and `-DeadlineSeconds` (default `30`). Without `-Serial`, exactly one `adb devices` entry in `device` state is required. No serial is hard-coded.

Deploy computes a deterministic build ID from SHA-256 hashes of the explicit known source manifest, stages all pushes below `/data/local/tmp/v70ai/.staging/<build-id>`, and moves staged files/directories into place only after every push succeeds. The allowlist is the root `start_on_phone.sh`, Android `llama-server`, the three multimodel model files, TTS jar/native libraries, Piper model directory, and built chat `dist` directory. Deploy reports the build ID and serial.

Start only runs the existing remote `/data/local/tmp/v70ai/start.sh`; it never deploys automatically. Stop reads only `/data/local/tmp/v70ai/run/{voice,vision,tts,asr}.pid`, validates each `/proc/<pid>/cmdline` against the expected service name, and sends targeted `kill` calls. It does not use `pkill` or broad process matching. Status reports the remote build ID, PID-file/cmdline state, and probes ports 8080/8081/8082 through temporary `adb forward tcp:0` ports and host `Invoke-WebRequest`; every temporary forward is removed in `finally`.

The root `start_phone_ai.bat` and `stop_phone_ai.bat` resolve their own directory and invoke the corresponding explicit PowerShell action. Start does not auto-deploy and neither wrapper contains a serial or broad kill command.

## Tests

Run from the repository root with the project Python executable:

```text
C:\Users\HP\AppData\Local\Programs\Python\Python313\python.exe review\tooling-tests.py
```

The test fixture binds only to loopback and covers missing hash refusal, already-complete verification without a request, HTTP 200 Range-ignore restart, interrupted transfer retry with 206, wrong `Content-Range` rejection, and hash mismatch cleanup. It performs no real downloads and does not start or restart phone services.

On this Windows device, the fixture suite could not be executed because both the
Python launcher and the configured Python 3.13 executable returned `Access is
denied` (the `py` launcher also points at a missing ArcGIS Python 2.7 path).
PowerShell parser validation of `tools/phone.ps1` passed, the forbidden-pattern
scope check passed, and `start_on_phone.sh` was hash-verified unchanged against
`D:\Local LLM Backups\before-fixes-20261213-1812`.
