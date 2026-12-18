# Local LLM Experiment

A 100% on-device AI assistant (text chat, live voice call, vision, screen analysis, neural TTS, and optional web search) built and benchmarked on a **vivo V70 FE** (MediaTek Dimensity 7360-Turbo, 12 GB RAM, UFS 3.1, Android 16/17).

> **Note:** Model weight files (`*.gguf`, `*.onnx`, `*.bin`), vendor C++ checkouts (`llama.cpp/`, `whisper.cpp/`), and API keys (`.tavily.key`) are intentionally excluded via `.gitignore`. Download the pinned models below to run locally.

---

## Features

- **Liquid Glass WebUI (`webui/`):** Pure HTML/CSS/JS frontend (zero framework dependencies) featuring Instagram-style floating frosted-glass header/composer overlays, frosted-glass model/voice/tools sheets, Gemini-style per-message actions (`Share`, `Copy`, `⋯` options with Thinking steps / Sources / Model badge, response timer, on-demand `Listen`), hold-to-Edit & resend on user messages, and a Gemini Live-style scrolling voice transcript.
- **Exclusive Multi-Model Routing (`text-models.ini`, `vision-models.ini`):** Dual `llama-router` instances (`--models-max 1`) keep only one model loaded in RAM at a time, with background pre-warming on model selection and automatic lazy `Qwen3-VL-4B` routing for photos/camera/video middle-frames (auto-unloads after 3 idle minutes).
- **Codex-Style 5-Level Reasoning Slider:** Controls native `llama.cpp` `reasoning_budget_tokens` (`Off / Low / Medium / High / Extra High`) on thinking-capable models (`Qwen3.5-2B`) and automatically hides on direct-only models.
- **Local Voice Pipeline (`whisper-server` + `multimodel/TtsServer.java`):**
  - **ASR:** `whisper.cpp` (`ggml-base.en-q5_1.bin` — `1.73 s` median, `154 MiB` RAM on 4× Cortex-A78 CPU).
  - **TTS:** Hot-swappable `sherpa-onnx` server supporting fast **Piper Lessac** (`22 kHz`) and full-precision FP32 **Kokoro-82M** (`24 kHz`, 6 US/UK voices) with 2-sentence concurrent prefetching and ~300k-word enriched lexicons.
- **Optional Web Search (`search-bridge/SearchBridge.java`, `webui/web-lookup.js`):** Loopback search bridge supporting **Tavily API** (`include_answer: true`, Google Web + Reddit + docs/news) via local `tavily.key` with automatic key-free multi-source fallback, greeting filtering, follow-up query resolution, and refusal auto-retry.
- **Optional Android Screen Companion (`screen-companion/`):** Native `MediaProjection` companion APK for consented single-frame screen Q&A.

---

## Measured Benchmarks (vivo V70 FE · 4× Cortex-A78 CPU, 2K ctx, `-ngl 0`)

| Model | Total / Active | Quant / Size | 8-Task Score | Median First Text | Median Gen Speed | Peak RSS (`VmHWM`) |
|---|---:|---:|---:|---:|---:|---:|
| **Qwen3.5-2B** *(Dense + Thinking)* | 2B / 2B | `Q4_K_M` (1.28 GB) | 8/8 | 1.081 s | 11.17 tok/s | 2.72 GiB |
| **Qwen3-4B-Instruct-2507** *(Dense)* | 4B / 4B | `Q4_K_M` (2.50 GB) | 8/8 | 2.060 s | 5.90 tok/s | 4.97 GiB |
| **Granite-3.1-3B-A800M** *(MoE)* | 3.3B / 0.8B | `Q4_K_M` (2.02 GB) | 7/8 | **0.799 s** | **25.89 tok/s** | 3.86 GiB |
| **Granite-4.0-H-Tiny** *(Mamba-2 MoE)* | 7B / ~1B | `Q4_K_M` (4.23 GB) | **8/8** | 1.119 s | 12.13 tok/s | 5.26 GiB |
| **LFM2-8B-A1B** *(Conv+GQA MoE)* | 8.3B / 1.5B | `Q4_0` (4.73 GB) | **8/8** | 0.994 s | 15.66 tok/s | 5.86 GiB |
| **Qwen3-VL-4B** *(Vision)* | 4B | `Q4_K_M` + mmproj | Exact OCR | ~22.1 s (fresh img) | — | 4.62 GiB |

Full raw benchmark JSONs live in `review/`.

---

## Models to Download Separately (Excluded from Git)

- **Text Models (GGUF):**
  - `Qwen3.5-2B-Q4_K_M.gguf` — `unsloth/Qwen3.5-2B-GGUF` (or official Qwen3.5 GGUF)
  - `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` — `unsloth/Qwen3-4B-Instruct-2507-GGUF`
  - `granite-3.1-3b-a800m-instruct-Q4_K_M.gguf` — `bartowski/granite-3.1-3b-a800m-instruct-GGUF`
  - `granite-4.0-h-tiny-Q4_K_M.gguf` — `ibm-granite/granite-4.0-h-tiny-GGUF` *(optional 7B/1B MoE)*
  - `LFM2-8B-A1B-Q4_0.gguf` — `LiquidAI/LFM2-8B-A1B-GGUF` *(optional 8.3B/1.5B MoE)*
- **Vision Model (GGUF + mmproj):**
  - `Qwen3-VL-4B-Instruct-Q4_K_M.gguf` + matching `mmproj`
- **Whisper ASR (`ggerganov/whisper.cpp`):**
  - `ggml-base.en-q5_1.bin` (`59.7 MB`, recommended) or `ggml-tiny.en.bin` (`77.7 MB`)
- **Neural TTS (`k2-fsa/sherpa-onnx`):**
  - Piper: `vits-piper-en_US-lessac-medium`
  - Kokoro: `kokoro-en-v0_19` (`model.onnx` FP32 `330 MB`, `voices.bin`, `tokens.txt`)
- **Optional Web Search Key:**
  - Create a local gitignored `.tavily.key` (or `/data/local/tmp/v70ai/tavily.key` on Android) containing your Tavily API key (`tvly-...`). Without a key, `SearchBridge` automatically falls back to key-free public web sources.

---

## Adapting This Project for iPhone / iOS

If you are porting this to **iPhone / iOS** (e.g., with Antigravity + Xcode):

1. **Reuse `webui/` directly:** Everything inside `webui/` (`index.html`, `theme.css`, `core.js`, `app.js`, `web-lookup.js`, `screen-tools.js`, `glass-art.webp`) is dependency-free HTML/CSS/JS. You can host it inside a SwiftUI `WKWebView` (loading from a local loopback server or `WKURLSchemeHandler`)—all Liquid Glass styling, voice call UI, Codex reasoning slider, and Hold-to-Edit UX work out of the box on Safari/WebKit!
2. **Replace the Android shell services with native iOS Frameworks (with Metal GPU acceleration!):**
   - **LLM + Vision (`:8080` / `:8081`):** Build `llama.cpp` as an iOS `XCFramework` with **Apple Metal (`GGML_METAL=ON`)**—iPhone Apple Silicon GPUs run `Qwen3.5-2B`, `Granite-4.0-H-Tiny`, and `LFM2-8B-A1B` significantly faster than Android CPU-only, especially for prompt prefill and vision! *(Watch iOS per-app memory limits: on 6–8 GB iPhones, enable `com.apple.developer.kernel.increased-memory-limit` entitlement and stick to `2B–4B` or `Granite-3.1-3B` unless on an 8–12 GB Pro iPhone.)*
   - **ASR (`:8083`):** Use `whisper.cpp` iOS `XCFramework` (CoreML / Metal) with `ggml-base.en-q5_1.bin`, or Apple's native on-device `SFSpeechRecognizer`.
   - **TTS (`:8082`):** Use `sherpa-onnx` iOS `XCFramework` for Piper / Kokoro-82M (and reuse `multimodel/lexicon-en-us.txt` for zero-OOV pronunciation), or `AVSpeechSynthesizer` as a lightweight fallback.
   - **Search (`:8086`):** Port the single-file `search-bridge/SearchBridge.java` (~230 lines) to Swift `URLSession` calling `https://api.tavily.com/search` (`include_answer: true`).
   - **Screen Sharing:** Replace `screen-companion/` (`MediaProjection`) with an iOS **ReplayKit Broadcast Upload Extension** (`RPBroadcastSampleHandler`).

---

## Repository Layout

- `webui/` — Complete Liquid Glass frontend (`index.html`, `theme.css`, `app.js`, `core.js`, `web-lookup.js`, `screen-tools.js`).
- `search-bridge/` — Loopback HTTPS search bridge (`SearchBridge.java`, `lookup.jar`).
- `multimodel/` — Local `sherpa-onnx` Piper/Kokoro HTTP TTS server (`TtsServer.java`) + enriched English lexicon.
- `screen-companion/` — Native Android `MediaProjection` screen-sharing companion APK source.
- `start_on_phone.sh`, `text-models.ini`, `vision-models.ini` — Android ADB deployment launcher & router presets.
- `tools/` — Safe deployment (`phone.ps1`), Chrome layout audit (`qwen-ui-layout.mjs`), Whisper & MoE phone benchmarks, and delivery verification (`verify-delivery.mjs`).
- `review/` — Host frontend regression suite (`47/47`) and raw phone benchmark JSON records.
- `PHONE_UPGRADE_RESULTS.md`, `MANUS_WORK_LOG.md`, `LOCAL_MOE_AND_VOICES.md` — Full engineering notes and experiment logs.
