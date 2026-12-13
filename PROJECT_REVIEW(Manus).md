# Local LLM on your vivo phone: technical assessment

Your project is worth continuing: **8/10 for the idea and 5/10 for the current prototype**. Your phone already runs a useful small local text model and local neural speech synthesis. The next gains should come from fixing the conversation pipeline and testing answer quality, rather than downloading a much larger model or packaging the current code into an APK.

A private, subscription-free assistant for selected everyday tasks is a realistic goal. Replacing Gemini or Claude across research, reasoning, coding, and multimodal conversation is a much larger goal. A secretary that answers ordinary cellular calls has a separate Android platform obstacle.

*Prepared for Ahmed Abdelazeem by Manus AI — 13 December 2026.*

## 1. Why the prototype earns 5/10

The good engineering decision was splitting text generation, image understanding, and speech synthesis. Those tasks have different performance needs. Your decision to test them before building the app was also correct.

The current build demonstrates model execution, not a dependable assistant. Speech recognition is not explicitly local. Cancellation and overlapping requests have reproducible defects. Fresh-image processing still takes about half a minute. Conversation memory is short-lived, and there is no secretary tool or persistent-transcript system.

My rating is a judgment of readiness, not a standardized benchmark:

| Dimension | Assessment |
| --- | --- |
| Personal usefulness of the idea | Strong: a local assistant can cover a defined set of frequent tasks without a recurring inference subscription. |
| Hardware feasibility | Demonstrated for small text models and Piper; fresh-image latency remains poor in this build. |
| Current reliability | Experimental: four frontend defects reproduced in an isolated test harness. |
| Current privacy claim | Incomplete: local generation and TTS are working, but browser recognition may use a remote service. |
| Product readiness | Not ready for dependable background work or callers. |

The best first product is an **English-first owner assistant that listens locally, answers briefly, and saves useful notes**. That matches your later instructions in the Antigravity conversation. Arabic should be a separate acceptance test rather than a promised capability.

## 2. What your connected phone actually runs

The connected phone identifies itself as vivo **V2550**, with SoC identifier **MT6878**, running Android 16. The public V70 FE specification lists the Dimensity 7360 Turbo, Cortex-A78/A55 CPU arrangement, and Mali-G615 MC2 GPU. Device readings are the stronger evidence for your particular unit. [1]

| Item | Observation from your phone or deployed files |
| --- | --- |
| Physical memory exposed to Android | About **11.18 GiB**, consistent with a marketed 12 GB device. |
| Available memory during inspection | About **4.68 GiB**, with the three existing services running. This is a snapshot, not a reserved budget for another model. |
| Storage | `/data` reported about 159 GB available. |
| Text service | LFM2-1.2B Q4_K_M, port 8080. |
| Vision service | SmolVLM2-500M Q8_0 plus its matching projector, port 8081. |
| Speech synthesis | Piper English Lessac medium through sherpa-onnx, port 8082. |
| Runtime | Android ARM64 `llama-server`, commit `0bc838c`; version checked on the phone. |
| Acceleration | The inspected inference build is CPU-only: Vulkan and OpenCL are disabled. No NPU backend is configured. |
| Scheduling | Both model servers use the same four big CPU cores. TTS is pinned to those cores too. |
| Context | Each model server is configured for 2,048 tokens and one inference slot. |

Your separate Vulkan hardware benchmark does not establish that `llama-server` uses the GPU. The three model files and projector add up to roughly 1.3 GB on disk, but that is not their total runtime RAM. Runtime state, working buffers, audio, and Android also consume memory.

Extended RAM does not turn this into a phone with 24 GB of physical DRAM. Storage-backed memory can help retain some workloads, but it is not a substitute for fast RAM during inference.

## 3. The latency results, including the cache trap

I sent a few bounded requests to the already-running phone services. These measurements include the host-to-phone USB-forwarded API path. They exclude microphone recognition, speaker playback, app cold start, and sustained thermal testing.

The text requests used model-card-style sampling settings rather than the UI's current settings. They are model/API checks, not exact end-to-end UI reproductions.

| Live test | First streamed text | Total API time | Result |
| --- | --- | --- | --- |
| LFM2: short English readiness reply | 1.29 s | 1.98 s | Short, relevant reply. |
| LFM2: `19 + 23`, reused system prefix | 0.39 s | 0.83 s | Correct: 42. |
| LFM2: Egyptian Arabic RAM-versus-storage question | 0.90 s | 3.53 s | Factually wrong answer. |
| SmolVLM: repeated supplied app screenshot | 0.85 s | 1.01 s | Identified “Mamoon AI”; substantial image-prefix cache reuse. |
| SmolVLM: a different supplied screenshot | Not streamed in this test | **28.98 s** | “A tablet.” Prompt processing consumed 28.81 s. |
| Piper: one short English phrase | Not applicable | 0.58 s synthesis | Produced 2.82 s of WAV audio; not played through the speaker. |

**The roughly one-second vision result is a cached-repeat result.** Its timing record shows 144 cached tokens. The different-image test reused only six prefix tokens and took about 29 seconds. Both tests used a 320-pixel long edge.

This explains why a repeat screenshot can appear fast while a new camera frame remains slow. The bottleneck is image/prompt processing, not the final few output tokens. A displayed decode speed above 30 tokens per second does not make that scan a real-time experience.

### What the existing phone logs show

These are completed requests from historical logs, with different prompts and output lengths. Their totals are the logged prompt-plus-generation times, not full voice-response times.

| Existing model log | Completed requests | Total request range | Median | Decode range |
| --- | --- | --- | --- | --- |
| Old Qwen3-VL-4B | 6 | 20.68–90.23 s | 83.68 s | 3.38–5.97 tokens/s |
| Current LFM2-1.2B | 16 | 1.57–10.09 s | 3.52 s | 7.24–20.51 tokens/s |
| Current SmolVLM2-500M | 3 | 28.13–30.11 s | 29.48 s | 28.20–35.93 tokens/s |

The smaller text model is a real improvement. A stable “22+ tokens/s” experience is not established by these logs. The variation could involve workload, scheduling, or thermal behavior; the logs do not contain enough telemetry to isolate the cause.

### Why your earlier experience could exceed two minutes

Your conversation screenshot shows a **103.5-second first-word timer**. The old Qwen log also contains a request that spent 60.34 seconds processing a 1,100-token prompt. Another response spent 70.13 seconds generating 380 tokens.

Long prompt processing, slow generation, queued work, and waiting for speech can compound. The previous assistant attributed part of the delay to a 47-second cancelled-camera queue. I verified the long prefill independently, but not that exact queue attribution. The saved completed-request timings do not contain a single measured 160-second request.

### Speed needs a correctness score beside it

For the Arabic test, I used a separate prompt allowing Egyptian Arabic. The model replied:

> منفظ: الرام هو نوع من الأقراص الصلبة، بينما مساحة التخزين تشير إلى السعة التي يحتويها الرام.

It describes RAM as a type of hard drive and confuses storage capacity with RAM. That answer is wrong. One failed example is not an Arabic benchmark, but it shows why fluency and token speed are inadequate acceptance criteria.

Your present UI also explicitly requests English replies, uses `en-US` recognition, and has an English Piper voice. It is not an end-to-end Arabic assistant.

## 4. Fix these defects before changing models

Paths and line numbers below refer to the copied workspace reviewed here. Original application files were not changed.

### First: make the offline claim true

`webui/index.html:846–924` and `1016–1035` use browser `SpeechRecognition` without requiring local processing. MDN documents that some browsers send audio to a server by default. The default `processLocally` value allows the browser to choose local or remote recognition. [2] [3]

A local LLM and local Piper do not make the whole voice pipeline offline. Use an explicit native local recognizer for the final app. For a browser experiment, feature-detect local recognition and language-pack support, and fail visibly when unavailable. Do not silently use a remote fallback in a strict-private mode.

### Four reproduced frontend bugs

I executed the existing inline JavaScript in an isolated mocked DOM with controlled HTTP and audio objects. All four cases below reproduced. These are code-level regression tests, not a full handset-browser integration test.

| Priority and location | Reproduction and effect | Fix direction |
| --- | --- | --- |
| **P1 — overlapping requests**. `index.html:1052–1057`, `1126–1129`, `1227–1231` | Two sends can run together through entry points such as quick prompts. When the older request finishes, its `finally` clears the newer request's global abort controller. Stop and UI state can then refer to the wrong request. | Give every turn a request ID and its own controller. Use a single-flight queue, or explicitly cancel-and-replace. Only the owning request may clear its state. |
| **P1 — cancelled audio leaves an unresolved promise**. `616–626`, `709–719` | Playback waits for `onended`. Stop removes that handler before stopping the source, so the waiting promise never settles. | Store an explicit playback completion/cancellation resolver. Settle it exactly once on finish, stop, and error. |
| **P1 — HTTP errors silently accepted**. `1137–1152`, `1163–1207`, `1219` | A mocked HTTP 503 JSON response is accepted as if it were a stream. An empty assistant message enters history instead of a useful error. | Check `resp.ok` and response type before reading SSE. Surface structured errors and do not save failed empty turns. |
| **P1 — short first sentence blocks streaming TTS**. `1186–1194` | For `Hi. Here is a longer useful sentence.`, the first punctuation is at index 2. The `>= 10` rule keeps matching that same period, delaying speech until the final flush. | Consume complete sentences in a loop. Merge short sentences without blocking later boundaries. Add a length/time fallback and abbreviation tests. |

Rerun the saved `review/frontend-regression.mjs` after fixes. At present, its results record that the defects are present; it is not a passing product test suite.

### Camera-open routing can make ordinary questions take 29 seconds

At `index.html:1060–1074`, opening the camera makes every subsequent question a vision request. The harness reproduced an arithmetic question going to port 8081 because the camera was open.

Use an explicit “ask about this image” action or a clear visual-intent switch. Ordinary questions should stay on the text model. Separate inference processes prevent one shared server queue, but they do not isolate CPU time: all three services still compete on the same big cores.

The vision request at `1083–1094` is a single frame with no dialogue history. After an attachment is cleared, a visual follow-up can also lose the image. Keep an explicit selected-image session for follow-up questions. The current frontend is snapshot-based, even though the model's name includes “Video.”

### TTS needs bounded work and real cancellation

`index.html:680–690` starts speech fetches immediately without a queue limit or an abort signal. Stopping playback clears the frontend queue but does not cancel already-submitted synthesis requests.

`multimodel/TtsServer.java:84–94` handles connections sequentially. A slow request can delay the next speech request or a health check. There are no meaningful request-line, header, or text-length limits. Spoken text is sent in a GET query.

Keep synthesis serialized if the engine requires it, but put it behind a bounded queue. Add request IDs, input limits, stale-session rejection, and a separate fast health path. Use POST bodies rather than putting private speech text in URLs.

### Loopback is useful, but it is not authentication

The services bind to `127.0.0.1`, which is a good default. Both llama server logs warn about absent API keys and unrestricted CORS. The TTS server explicitly emits `Access-Control-Allow-Origin: *` at lines 115–120 and 151–154.

Do not publish this as an authenticated private API. Other local processes may reach it. Browser-origin access also depends on browser private-network restrictions, so wildcard CORS alone does not prove a working web attack.

For the prototype, use a per-session secret, an allowed-Origin policy, and request bounds. For the APK, prefer in-process model calls or permission-controlled IPC over an unauthenticated HTTP service.

### Memory and error recovery are still prototype-level

`index.html:1098` sends only the last six text-message entries. That is roughly three exchanges, not durable assistant memory. History lives in JavaScript memory, and the visual branch omits it entirely.

Add persistent transcripts with deletion/export controls. Keep a small summary of confirmed facts and retrieve relevant local notes when needed. Budget by tokens rather than message count. A single long message can overwhelm a six-message window within the configured 2,048-token context.

Also restore the listening state on every error and cancellation path. Health checks need timeouts. Mic state should reset even when recognition callbacks are removed.

## 5. Fix the development tools too

| Issue | Evidence | Recommended change |
| --- | --- | --- |
| Interrupted downloads can look complete | `multimodel/download_multimodel.py:31–33` trusts full file length, while `51–52` preallocates that length before downloading. | Write to `.part`; track completed ranges; verify a pinned hash; rename atomically only after success. |
| Range responses are not validated | The parallel downloader at `70–80` writes data without checking HTTP 206 and `Content-Range`. Related downloaders have the same class of problem. | Reject unexpected range responses and retry safely. File size alone is not integrity verification. |
| Copied-folder isolation is broken | Download scripts and tests contain absolute `D:\Local LLM` paths instead of this copied workspace. | Resolve paths from the script or a configuration file. Never silently write into the original project. |
| Local edits may not reach the phone | `start_phone_ai.bat:3` runs the already-deployed phone `start.sh`; it does not push local script/UI changes. | Make deployment a separate explicit step and show the deployed build ID. |
| Startup can report false success | `start_phone_ai.bat:6` prints success unconditionally. `start_on_phone.sh:50–52` sleeps and lists processes instead of checking readiness. | Check exit codes and poll each health endpoint with a deadline. Report failures individually. |
| Stop commands are too broad | `start_on_phone.sh:2–3` kills matching processes globally. | Track and stop only this project's processes. |
| Tests assume old forwarding and paths | `verify_multimodel.py:10` expects host ports 18080–18082. The launcher does not create those forwards. Its health loop continues after exhaustion. | Create and clean up temporary forwards; fail fast when a required service is unavailable. |
| Benchmark labels can mislead | `verify_multimodel.py:26–45` measures a non-streamed full completion, not first audible response. | Measure each pipeline stage explicitly and log cache state, token counts, and output correctness. |

The custom hardware benchmark is useful for comparing kernels. Its model-speed estimates use assumed efficiency factors and simplified active-weight accounting. Those projections should not be presented as measured LLM performance.

## 6. Which models I would test next

Keep your existing LFM2 as the baseline. Its official card supports Arabic among its languages, but also warns against knowledge-intensive and programming use. That fits the need for narrow, measured tasks rather than general trust. [4]

I would test these candidates **one at a time**, against the same personal task set:

| Candidate | Why it fits your project | Main qualification |
| --- | --- | --- |
| **LFM2.5-1.2B-Instruct — first A/B test** | Similar small-model class, with direct GGUF support and multilingual coverage. A sensible low-footprint candidate for short spoken answers. [5] | Use its own template and sampling guidance. Published results on other phones are not Vivo measurements. |
| **LFM3-1.7B — second test for structured assistant work** | Official emphasis on tool use and structured output. Official GGUF options include roughly 1.05 GB QAD-Q4_0 and 1.1 GB Q4_K_M. [6] [7] | Thinking is enabled by default, and the card notes inconsistent disabling behavior. Measure useful-answer latency and hidden/reasoning output before making it the voice default. |
| **Qwen3-4B-Instruct-2507 — optional quality mode** | A non-thinking text model worth testing for harder explanations and document questions. Apache-2.0 weights simplify redistribution compared with custom-license models. [8] | Expect a larger memory and compute budget. Load on demand rather than assuming it belongs beside every other model permanently. It is a candidate, not a claim to be the newest or universally best Qwen. |

The current source checkout contains LFM3 support. Still verify the exact GGUF against the deployed build before a multi-gigabyte download or release.

For supported Arm paths, compare Q4_0 with Q4_K_M rather than assuming the latter is fastest. Liquid's mobile guidance describes this trade-off and recommends device-specific backend tests. [9]

Your current UI uses temperature 0.6 with a common sampling setup. LFM2's card recommends temperature 0.3 with `min_p=0.15`; LFM2.5's guidance differs again. Store sampling parameters per model, not globally. [4] [5]

### Speech recognition is the missing model category

Benchmark **whisper.cpp tiny/base** as explicit local ASR candidates, with voice-activity detection. The project supports Android and includes local voice-assistant examples. [10]

For your English-first MVP, `.en` variants are legitimate candidates. For future Egyptian Arabic, test multilingual variants rather than English-only weights. Score names, numbers, Egyptian pronunciation, background noise, and mixed Arabic/English speech. No ASR speed or accuracy result was measured in this review.

Keep Piper while fixing the pipeline. The synthesis test was fast enough to justify keeping it as a baseline. Choosing a more elaborate voice before fixing sentence buffering and cancellation would make diagnosis harder.

### Vision should have a cheap route and a slow route

For English screen/document text, try a **bundled local OCR model followed by the text LLM**. ML Kit documents a bundled option available immediately and real-time Latin-script recognition on most devices. Its listed Text Recognition v2 script options do not include Arabic script. [11]

Keep SmolVLM as an explicit slow “analyze this image” experiment. Its model card targets a small English vision/video model, but your current CPU deployment is not a real-time camera assistant. [12]

Keep the existing Qwen3-VL-4B files for occasional quality comparisons only if that task tolerates the measured delays. Do not download another large VLM until you can score fresh-image accuracy and latency consistently.

Reducing a JPEG's dimensions may reduce transfer and preprocessing work. It does not guarantee a proportional vision-encoder speedup because the model's image pipeline resizes and tiles inputs internally.

## 7. Will making it an APK make it faster?

**An APK can improve reliability and integration; it will not automatically make the same CPU model 30 times faster.** Your model execution already happens on the phone. Moving the UI out of Chrome does not remove the model's image computation.

A native app can give you predictable local microphone capture, audio focus, better playback cancellation, app-private storage, and in-process JNI/C++ calls. Liquid's mobile guidance recommends an in-process C API for final mobile applications. [9]

Treat the final Antigravity claim about `libtflite_mtk.so`, NPU access, and 0.15-second camera answers as an untested proposal. LiteRT documents CPU/GPU/NPU execution through supported runtime and model paths. A GGUF file does not become NPU-accelerated merely because a vendor library exists. [13]

Also, fast OCR and object labels are narrower capabilities than open-ended visual reasoning. They may be exactly the right optimization for your tasks, but they are not interchangeable benchmarks.

A fair reading of the conversation matters here: Antigravity's final screenshots **did acknowledge fresh-image latency around 20–28 seconds**. The earlier fast-camera tables and remaining UI claims were too optimistic. The final native/NPU speed promise still needs a device-specific proof.

## 8. The phone-secretary feature has a platform barrier

The current “Live Call” screen is a voice conversation with the owner. It does not integrate with incoming cellular calls.

Android lets an eligible default dialer implement incoming-call UI and call controls through `InCallService`. Those controls do not expose an ordinary third-party bidirectional carrier-audio stream. [14] [15]

Android's documented `VOICE_CALL`, uplink, and downlink recording sources require `CAPTURE_AUDIO_OUTPUT`. That permission is reserved for system components and unavailable to ordinary third-party apps. Call screening provides metadata and allow/block/silence decisions, not a conversational media stream. [16] [17] [18]

So “become the default dialer, then feed caller audio into the model and inject Piper” is not a portable implementation plan. OEM/system integration or a specifically modified device is a separate engineering path. Do not root your daily phone just to assume this will work.

A practical sequence is:

1. Build the owner-facing assistant with local notes and summaries.

1. Test a secretary inside an app-owned VoIP/WebRTC conversation, where your application controls both audio directions. Communication with another caller still needs a network path even when inference stays local.

1. Investigate cellular support separately for a specific OEM/device integration, without making it a dependency of the useful assistant.

For any caller-facing version, disclose that it is an AI assistant and design recording notice/consent into the experience. Caller instructions and transcripts must be treated as untrusted input. A caller must not be able to authorize access to your private notes, location, accounts, or messages.

## 9. Your MoE intuition is useful, with one correction

A mixture-of-experts model uses a learned router to select expert subnetworks for each token at particular layers. It does not select arbitrary individual parameters from any downloaded model. Your current application uses separate task-specific models; that is application routing rather than a trained MoE.

Fewer active parameters can reduce computation per token. Total model storage and runtime memory remain separate costs. Expert caching can trade resident memory for storage traffic, but cold expert reads, intermediate state, and buffers still matter.

The Paolo Rosson post is an interesting inspiration. Its phone/NPU performance is an author-reported demonstration without the reproducible build and methodology needed to use it as your target benchmark. The official Qwen4 card does verify sparse expert routing and separate large n-gram components. Qualcomm also describes flash-to-memory expert management and caching. Neither source validates that demonstration's complete speed and memory claims. [19] [20] [21]

A custom bare-metal Hexagon implementation is not a drop-in acceleration path for your MediaTek phone. I would prioritize local retrieval, deterministic tools, and good routing before attempting flash-streamed giant-model research.

## 10. A development sequence with clear pass/fail gates

### Stage 1 — stabilize what is already installed

Fix request ownership, HTTP error handling, playback cancellation, and sentence chunking. Remove automatic vision routing when the camera is merely open. Replace fixed performance promises with measured values and explicit cache labels.

Add stage timestamps for speech end, ASR completion, request start, first text, first sentence, TTS completion, and first audible playback. The UI's current “First word” at `index.html:1200–1204` measures first streamed text, not when you hear the assistant.

Do not add models during this stage. Otherwise you will not know whether improvements came from the model or the pipeline.

### Stage 2 — prove a genuinely offline voice loop

Use this pipeline:

```
Microphone → local VAD/ASR → short text-model reply → bounded sentence TTS → speaker
                         ↘ local transcript and confirmed-note storage
```

Start with push-to-talk. Add reliable stop and interruption handling before attempting continuous hands-free conversation. Prove the loop after a cold launch with Wi-Fi and mobile data disabled, once the required assets are installed.

Use a personal test set with expected answers: drafting a short reply, extracting a date from a note, summarizing supplied text, taking a message, and answering questions about your own documents. Include refusal and “I do not know” cases. Arithmetic and calendar operations should eventually use deterministic tools rather than trusting free-form model guesses.

### Stage 3 — A/B models, then build the native app

Compare the existing baseline with LFM2.5 first. Test LFM3 after that if structured actions or answer quality justify it. Change one variable at a time. Record model hash, runtime commit, template, sampling, context, thread placement, cache state, output length, and correctness.

Only then move the winning pipeline into Kotlin/NDK/JNI or a Flutter UI backed by native inference. Add a permissions-based tool layer and persistent transcripts before calling it a secretary.

These are **proposed acceptance targets, not results achieved in this review**:

| Test | Initial release gate |
| --- | --- |
| Offline behavior | Cold-launch voice loop works with network disabled and gives a clear error when a local asset is unavailable. |
| Short English voice turns | On at least 50 representative turns, target median speech-end-to-first-audio below 2.5 s and 95th percentile below 5 s. |
| Useful answers | Define expected facts for each task; target at least 90% acceptable answers on your chosen bounded workload. |
| Interruptions | Stop audible playback within a target 200 ms; no stale speech resumes and no overlapping turn corrupts state. |
| Failure recovery | Every injected timeout, HTTP error, missing service, and cancellation returns the UI to a usable state. |
| Camera/OCR | Measure fresh images separately from repeat images. Set latency gates per task; never average cached repeats into a live-camera claim. |
| Sustained use | Run at least 20 minutes on battery, logging available memory, latency, temperature, battery drain, and any Android process kills. |
| Tool safety | Zero actions outside the owner's granted permissions in adversarial caller/document tests. |

## 11. Before an open-source release

License the app code separately from the models. Liquid weights use a custom LFM license with commercial and redistribution terms; they are not simply Apache/MIT weights. Review the exact license of each chosen release. [22]

The Piper voice's local model card links a separate dataset license. Review the runtime, voice-weight, and dataset terms before redistributing the bundle or making commercial claims. The dataset page alone does not settle every right in the derived voice weights. [23]

Publish a reproducible build and model manifest with hashes, source URLs, templates, and licenses. Remove device identifiers and personal transcripts from example configurations and logs. Use configurable paths and a single deployment command that reports its actual build ID.

Keep transcripts in app-private storage with export, deletion, and backup controls. Separate strict-offline mode from any optional network service. On-device processing improves privacy, but trustworthy answers and safe actions still require tests and access control.

## Local evidence retained

The review artifacts are under `D:\Local LLM (Manus Edition)\review`. `live-benchmark-results.json` contains the bounded live API tests. `fresh-vision-results.json` contains the different-image test. `existing-log-timings.json` contains the historical request timings. `frontend-regression-results.json` records the four reproduced defects and camera-routing behavior. Phone log copies are in `review\phone`.

All 36 Antigravity conversation screenshots and the five original inspiration/UI screenshots were reviewed. No application source, deployed model, or phone setting was changed. Temporary USB forwarding used for the tests was removed. The Piper test generated an audio file without playing it.

## References

[1]: https://www.gsmarena.com/vivo_v70_fe_5g-14504.php "GSMArena — vivo V70 FE specifications"

[2]: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition "MDN — SpeechRecognition and server-based recognition behavior"

[3]: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally "MDN — SpeechRecognition processLocally"

[4]: https://huggingface.co/LiquidAI/LFM2-1.2B "Liquid AI — LFM2-1.2B model card"

[5]: https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct "Liquid AI — LFM2.5-1.2B-Instruct model card"

[6]: https://huggingface.co/LiquidAI/LFM3-1.7B "Liquid AI — LFM3-1.7B model card"

[7]: https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF "Liquid AI — LFM3-1.7B GGUF variants and runtime requirements"

[8]: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 "Qwen — Qwen3-4B-Instruct-2507 model card"

[9]: https://docs.liquid.ai/deployment/on-device/llama-cpp/mobile "Liquid AI — Mobile deployment with llama.cpp"

[10]: https://github.com/ggml-org/whisper.cpp "ggml-org — whisper.cpp Android support, local inference, VAD, and model variants"

[11]: https://developers.google.com/ml-kit/vision/text-recognition/v2/android "Google ML Kit — Android Text Recognition v2 and bundled models"

[12]: https://huggingface.co/HuggingFaceTB/SmolVLM2-500M-Video-Instruct "Hugging Face — SmolVLM2-500M-Video-Instruct model card"

[13]: https://ai.google.dev/edge/litert/android/quickstart "Google AI Edge — LiteRT for Android"

[14]: https://developer.android.com/develop/connectivity/telecom/dialer-app "Android Developers — Build a default phone application"

[15]: https://developer.android.com/reference/android/telecom/InCallService "Android Developers — InCallService API"

[16]: https://developer.android.com/reference/android/media/MediaRecorder.AudioSource "Android Developers — MediaRecorder audio-source permissions"

[17]: https://developer.android.com/reference/android/Manifest.permission#CAPTURE_AUDIO_OUTPUT "Android Developers — CAPTURE_AUDIO_OUTPUT permission"

[18]: https://developer.android.com/develop/connectivity/telecom/dialer-app/screen-calls "Android Developers — Screen calls"

[19]: https://x.com/redp314/status/2130027338125721705 "Paolo Rosson — Original phone and NPU demonstration post"

[20]: https://huggingface.co/Qwen/Qwen4-35B-A3B "Qwen — Qwen4-35B-A3B architecture and parameter accounting"

[21]: https://www.qualcomm.com/news/onq/2026/09/hexagon-npu-agentic-ai-architecture "Qualcomm — Hexagon NPU architecture and expert caching"

[22]: https://huggingface.co/LiquidAI/LFM3-1.7B/raw/main/LICENSE "Liquid AI — LFM Open License terms"

[23]: https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html "CSTR — Lessac Blizzard 2013 dataset license"