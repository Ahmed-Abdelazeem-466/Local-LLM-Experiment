# Local Piper HTTP server fixes

Date: 2026-12-13

## Scope

Only these requested files were changed or created:

- `multimodel/TtsServer.java`
- `tools/build-tts.ps1`
- `review/tts-server-tests.py`
- `review/tts-change-notes.md`

The phone, frontend, launcher, downloaders, Git state, and model files were not changed or deployed.

## Server changes

- `POST /tts` now accepts a `text/plain; charset=utf-8` body and strictly rejects malformed UTF-8.
- `GET /tts?text=...` remains available for local compatibility; both paths enforce a 2,048-character text bound.
- Request line, headers, header count, body bytes, `Content-Length`, transfer encoding, method, and content type are bounded and validated. Chunked bodies are explicitly rejected because the prototype requires a bounded `Content-Length`.
- The server binds to `127.0.0.1`, closes each connection after one request, and applies a 15-second socket timeout.
- Connection handling uses a bounded executor. Synthesis uses a separate single-worker executor with a bounded queue (default capacity 2); a full synthesis queue returns HTTP 429 while `/health` remains available to other connection workers.
- `TTS_THREADS` controls the sherpa model thread count and defaults to 2. Invalid values safely fall back to 2.
- `--mock` starts without JNI/model initialization. `--mock-delay-ms=N` adds a controlled delay and returns deterministic valid PCM WAV. `--synth-queue=N` is available for bounded-queue testing.
- CORS responses only echo loopback origins (`127.0.0.1`, `localhost`, or `[::1]`); non-loopback origins are not allowed for preflight.

## Host verification

Command run from `D:\Local LLM`:

```powershell
python review\tts-server-tests.py
```

The test harness compiles all existing `multimodel\*.java` sources with:

```powershell
javac --release 11 -d <temporary-directory> multimodel\*.java
```

The host compile passed with JDK 17.0.19 (only the existing deprecation note from `OfflineTts.java` was emitted). The Python test command could not execute on this device: `python.exe` under the configured AppData path was denied by the device execution policy, and `py -3` reported no usable runtime. Therefore the Python suite itself is not marked as passed here.

An equivalent JDK/PowerShell smoke run did pass after compiling with `javac --release 11`: mock startup, health during a 700 ms delayed synthesis, valid RIFF/WAVE POST response, 405 method rejection, and 429 bounded-queue overload were all observed. The Python suite contains the additional 413 body-limit, 415 media-type, and request-line assertions.

## Android build

The authorized build command is:

```powershell
powershell -ExecutionPolicy Bypass -File tools\build-tts.ps1
```

The script compiles with `javac --release 11`, invokes:

```text
C:\Users\HP\AppData\Local\Android\Sdk\build-tools\35.0.0\d8.bat --lib C:\Users\HP\AppData\Local\Android\Sdk\platforms\android-35\android.jar
```

and packages the resulting `classes.dex` into `multimodel\tts_server.jar`. The Java compilation phase passed. The requested SDK files are visible to non-throwing existence checks, but invoking `d8.bat` was denied by the device execution policy, so the dex/jar packaging phase could not run here. No SDK was installed and no global packages were changed.

## Deployment

No phone deployment was attempted, as requested.
