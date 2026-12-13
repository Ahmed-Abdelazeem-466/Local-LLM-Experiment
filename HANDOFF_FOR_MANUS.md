# Handoff brief for Manus — Local LLM (vivo V70 FE)

Work directly in `D:\Local LLM`. Your own review (`PROJECT_REVIEW(Manus).md`) is the spec.

## Before you start
- Back up first: `git init` and commit everything as-is (exclude `*.gguf`, `*.onnx`, `llama.cpp/`, `multimodel/*.tar.bz2` with a `.gitignore`). Commit after each step below.
- Phone: ADB serial `10JG3Q00CL00069`. Deployed files live in `/data/local/tmp/v70ai/`. Services: LFM2-1.2B `:8080` (also serves the WebUI), SmolVLM2-500M `:8081`, Piper TTS `:8082`. Start them with `sh /data/local/tmp/v70ai/start.sh`.
- Do NOT change models, download new LLMs, or start the APK in this session.

## Scope, in order
1. **Frontend fixes in `webui/index.html`:**
   - A request ID and its own AbortController for each turn; only the request that owns that state may clear it.
   - Playback cancellation must settle the waiting promise exactly once (on finish, stop, or error).
   - Check `resp.ok` and the content type before reading the stream; show the error; never save empty turns.
   - Sentence chunking loop: merge short sentences, don't stall on an early period, add a length/time fallback.
   - Opening the camera must NOT route every question to vision. Add an explicit "Ask about this image" action and keep the selected image for follow-up questions.
   - Health checks need timeouts; reset the mic and listening state on every error and cancel path.
2. **TTS server (`multimodel/TtsServer.java`):** accept POST bodies, enforce input length limits, use a bounded queue, and keep `/health` responsive while synthesis runs. Rebuild `tts_server.jar` (javac `--release 11`, then d8 with android-35 `android.jar`) and redeploy.
3. **Tooling:**
   - Downloaders: write to `.part` files, validate HTTP 206 and Content-Range, verify a hash, rename only after success.
   - Use relative or configurable paths.
   - Separate deploy and start steps that each report a build ID.
   - Start-up must poll the health endpoints with a deadline instead of printing success unconditionally.
   - Stop only this project's own processes (track their PIDs).
4. **Local speech-to-text:** whisper.cpp (`tiny.en` / `base.en`) with voice activity detection, push-to-talk first. Do not silently fall back to Chrome's speech recognition in strict-offline mode.

## Definition of done
- `review/frontend-regression.mjs` passes.
- At least 20 English voice turns measured on the phone with Wi-Fi and mobile data OFF, logging: speech end → ASR done → first text → first sentence ready → first audio heard.
- Fresh-image and cached-image vision timings reported separately.

## End-of-day sheet (save as `MANUS_WORK_LOG.md`, or an .xlsx, in this folder)
For each change: file(s) touched, what changed and why, the commit hash, how it was tested, the result, and anything left unfinished or risky. Also list every file deployed to the phone and the final `start.sh` contents.
