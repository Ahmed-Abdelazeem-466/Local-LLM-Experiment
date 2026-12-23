# Local LLM Experiment — Pocket AI

A 100% on-device AI assistant (**text chat, live voice call, vision, screen capture, local TTS, multi-chat history, and optional web search**) packaged as a standalone **Android APK (`Pocket AI`)** and benchmarked on a **vivo V70 FE** (MediaTek Dimensity 7360-Turbo, `11.21 GiB` physical RAM, UFS 3.1, Android 17 / SDK 37).

> **Note:** Model weight files (`*.gguf`, `*.onnx`, `*.bin`), vendor C++ checkouts (`llama.cpp/`, `whisper.cpp/`), built APKs (`*.apk`), signing keystores, and API keys (`.tavily.key`) are intentionally excluded via `.gitignore`.

---

## Features

- **Standalone Android App (`android-app/`, `Pocket AI`):**
  - Native `specialUse` ForegroundService (`LocalAiService.java`) booting all **5 local engines in < 1 second** with zero PC/ADB dependency.
  - Native **16 kHz `AudioRecord`** microphone capture (`MainActivity.java`) feeding Whisper ASR directly (bypasses Android 17 WebView mic conflicts).
  - Built-in **`MediaProjection`** single-frame screen capture (`ScreenCaptureService.java`).
  - **120 Hz display mode** + GPU-composited spring animations (`theme.css`, `app.js`).
  - Durable **multi-chat history** saved privately in `files/chats.json` (survives WebView cache clears; up to 80 chats / 200 messages each).
  - Repeatable 1-command build script (`tools/build-pocketai.ps1`) packaging `libllama_router.so`, `libwhisper_server.so`, and `libsherpa-onnx-jni.so`.
- **Liquid Glass WebUI (`webui/`):** Dependency-free HTML/CSS/JS frontend with floating frosted-glass header/composer pills, status-bar scrim, animated sheets, hold-to-edit & resend, Gemini-style per-message actions (`Share`, `Copy`, `⋯` options with Thinking steps / Sources / Model badge, response timer, on-demand `Listen`), and a scrolling Voice Session transcript.
- **Exclusive Multi-Model Routing (`PocketAiApp.java`, `text-models.ini`, `vision-models.ini`):**
  - Dual `llama-router` instances (`--models-max 1`) keep only one model loaded in RAM at a time.
  - Startup default: **`LFM2-8B-A1B MoE`**, plus **`Granite-4.0-H-Tiny MoE`**, **`Qwen3-4B`**, **`Qwen3.5-2B`** (5-level Codex reasoning slider: `Off / Low / Medium / High / Extra High`), and auto-routed **`Qwen3-VL-4B`** vision for photos/camera/video middle-frames/screen captures.
  - Mobile-tuned `llama.cpp` flags: `--poll 0 --batch-size 512 --ubatch-size 256 --cache-type-k q8_0 --cache-type-v q8_0 --cache-ram 0 --ctx-checkpoints 0 --no-warmup`, `cpu-strict = 0` (avoids OriginOS `cpuset` `EINVAL` throttling).
- **Local Voice Pipeline:**
  - **ASR (`whisper-server` `:8083`):** **`ggml-base.en-q5_1.bin`** with beam-2 decoding (`-bo 2 -bs 2`, `~1.7 s`) + in-app toggle to **`ggml-small.en-q5_1.bin`** (`~6.4 s`, stronger proper nouns & accents) and English dictation prompt hint.
  - **TTS (`LocalTtsServer.java` `:8082`):** In-process `sherpa-onnx` **Piper Lessac** (`22 kHz` fast offline voice; Kokoro removed to save `356 MB` and keep voice replies fast).
- **Optional Web Search (`LocalSearchBridge.java` `:8086`, `webui/web-lookup.js`):** Loopback bridge supporting **Tavily API** via app-private `files/tavily.key` with automatic key-free open-web fallback, greeting filtering, follow-up query resolution, and refusal auto-retry.

---

## 120-Question Benchmark v2 (`Q1–Q120`, vivo V70 FE · Android 17)

Full unified sheet: **[BENCHMARK_V2_ALL_RESULTS.md](BENCHMARK_V2_ALL_RESULTS.md)**  
Companion sheets: [BENCH_V2_CORRECT_AND_REASONING.md](BENCH_V2_CORRECT_AND_REASONING.md) · [BENCH_V2_MISSES_AND_REASONING.md](BENCH_V2_MISSES_AND_REASONING.md) · [BENCH_V2_QWEN35_OFF_VS_LOW.md](BENCH_V2_QWEN35_OFF_VS_LOW.md)

| Rank | Model | Quant / Size | Gen `tok/s` | Prefill `tok/s` | `Doc C` (~600t) TTFT | Peak HWM | **Score `/120`** |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | **Granite-4.0-H-Tiny MoE** (`7B/1B`) | `Q4_K_M` (`4.23 GB`) | 12.81 | **52.65** | **9.86 s** | 4.68 GiB | **88.0 (73.3%)** |
| 2 | **LFM2-8B-A1B MoE** (`8.3B/1.5B`) | `Q4_0` (`4.73 GB`) | **15.39** | 48.36 | 17.32 s | 5.05 GiB | **88.0 (73.3%)** |
| 3 | **Qwen3-4B-Instruct-2507** (`4B`) | `Q4_K_M` (`2.50 GB`) | 5.62 | 17.39 | 37.39 s | 4.87 GiB | **86.5 (72.1%)** |
| 4 | **Qwen3.5-2B** (`Thinking Off`) | `Q4_K_M` (`1.28 GB`) | 10.25 | 42.53 | 22.88 s | **2.50 GiB** | **78.5 (65.4%)** |
| 5 | **Qwen3.5-2B** (`Thinking Low, b=96`) | `Q4_K_M` (`1.28 GB`) | 10.24 | 43.02 | 23.10 s | **2.50 GiB** | **76.5 (63.7%)** |
| 6 | **Granite-3.1-3B-A800M MoE** (`3.3B/0.8B`) | `Q4_K_M` (`2.02 GB`) | 20.83 | 50.57 | 9.21 s | 3.80 GiB | 47.0 (39.2%) |

### Real Vulkan GPU (`Mali-G615 MC2`) vs CPU (`4× Cortex-A78`) Benchmark

Compiled a real Android `arm64-v8a` `llama.cpp` (`0bc838c`) Vulkan build (`1,244/1,244` SPIR-V shaders, detected `Vulkan0: Mali-G615 MC2`, `11541 MiB free`) and tested side-by-side on **`Qwen3.5-2B-Q4_K_M`** (`22`-token prompt → `32`-token reply, `23 °C`):

| Backend | Prompt Prefill | Token Decode | Total Wall Time | Binary Size |
|---|---:|---:|---:|---:|
| **CPU (Production `libllama_router.so`, `-ngl 0`)** | **21.46 tok/s** | **6.18 tok/s** *(up to ~11.2 tok/s at full boost)* | **6.06 s** | **15.5 MB** |
| **Vulkan GPU (`llama-server-vk`, `-ngl 99`)** | **1.76 tok/s** *(12.2× slower)* | **4.50 tok/s** *(1.4× slower)* | **19.40 s** *(3.2× slower)* | **34.5 MB** |

Raw hardware kernel benchmark (`bench/v70fe_hw_bench` on Android 17):
- **4× Cortex-A78 CPU:** `Q4_0 = 15.03 GB/s` · `INT8 Prefill = 476.6 GOPS`
- **Mali-G615 MC2 GPU (Vulkan 1.3):** `Q4_0 = 4.23 GB/s` · `FP16 Prefill = 168.7 GFLOPS`

**Takeaway:** Pocket AI intentionally keeps LLM inference on the **4× Cortex-A78 CPU** (`3.2×` faster replies, `12.2×` faster prefill, `19 MB` smaller APK, zero shader-compile stutter) while using Mali-G615 MC2 for **120 Hz Liquid-Glass UI rendering**.

### Whisper ASR Benchmark (`review/whisper-android17-bench.json`)

| Model | Size | Median Latency | Peak RAM (`VmHWM`) |
|---|---:|---:|---:|
| `tiny.en` | 77.7 MB | 1.15 s | 148.1 MiB |
| **`base.en-q5_1`** *(default, beam-2)* | 59.7 MB | **1.73 s** | **154.1 MiB** |
| **`small.en-q5_1`** *(optional toggle)* | 190.1 MB | 6.43 s | 349.1 MiB |

---

## Models to Download Separately (Excluded from Git)

- **Text Models (GGUF):**
  - `LFM2-8B-A1B-Q4_0.gguf` — `LiquidAI/LFM2-8B-A1B-GGUF` *(default startup model)*
  - `granite-4.0-h-tiny-Q4_K_M.gguf` — `ibm-granite/granite-4.0-h-tiny-GGUF`
  - `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` — `unsloth/Qwen3-4B-Instruct-2507-GGUF`
  - `Qwen3.5-2B-Q4_K_M.gguf` — `unsloth/Qwen3.5-2B-GGUF`
- **Vision Model (GGUF + mmproj):**
  - `Qwen3-VL-4B-Instruct-Q4_K_M.gguf` + matching `mmproj`
- **Whisper ASR (`ggerganov/whisper.cpp`):**
  - `ggml-base.en-q5_1.bin` (`59.7 MB`, default) and/or `ggml-small.en-q5_1.bin` (`190.1 MB`, accurate mode)
- **Neural TTS (`k2-fsa/sherpa-onnx`):**
  - Piper: `vits-piper-en_US-lessac-medium`
- **Optional Web Search Key:**
  - Enter inside **`Pocket AI → ⋯ → App & engines → Tavily API key`** (saved privately in `files/tavily.key`), or use `.tavily.key` locally for ADB testing.

---

## Adapting This Project for iPhone / iOS

1. **Reuse `webui/` directly:** Dependency-free HTML/CSS/JS — host it inside a SwiftUI `WKWebView` with Liquid-Glass styling, 120 Hz ProMotion animations, multi-chat history, and Codex reasoning slider out of the box.
2. **Replace the Android services with native iOS Frameworks (with Apple Metal GPU):**
   - **LLM + Vision:** Build `llama.cpp` as an iOS `XCFramework` with **`GGML_METAL=ON`** (Apple Silicon GPUs outperform mobile CPU on prefill and vision).
   - **ASR:** `whisper.cpp` iOS `XCFramework` (CoreML/Metal) or `SFSpeechRecognizer`.
   - **TTS:** `sherpa-onnx` iOS `XCFramework` for Piper Lessac, or `AVSpeechSynthesizer`.
   - **Search:** Port `android-app/src/com/ahmed/pocketai/LocalSearchBridge.java` to Swift `URLSession`.
   - **Screen Capture:** Replace `ScreenCaptureService.java` with a ReplayKit Broadcast Upload Extension.

---

## Repository Layout

- `android-app/` — Standalone **Pocket AI** Android APK source (`MainActivity`, `LocalAiService`, `LocalTtsServer`, `LocalSearchBridge`, `ScreenCaptureService`, `PocketAiApp`).
- `webui/` — Complete Liquid-Glass frontend (`index.html`, `theme.css`, `app.js`, `core.js`, `web-lookup.js`, `screen-tools.js`, `glass-art.webp`).
- `tools/` — APK build pipeline (`build-pocketai.ps1`), ADB deployment (`phone.ps1`), and benchmark runners (`bench-v2-*.mjs`, `whisper-phone-bench.mjs`, `moe-phone-bench.mjs`).
- `bench/` — Synthetic hardware microbenchmark (`v70fe_hw_bench.cpp` + Vulkan compute shaders).
- `review/` — Host frontend regression suite (`50/50`) and raw benchmark JSONs.
- `BENCHMARK_V2_ALL_RESULTS.md` & `STRESS_TEST_*.md` — Full benchmark reports, reasoning traces, and scorecards.
