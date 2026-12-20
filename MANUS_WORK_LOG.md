# Phone assistant repairs — 13 December 2026

**Current build: `7c271f2bfdaab1c6` · 13 December 2026, about 22:07.** The light liquid-glass interface and local-only model selector supersede the earlier Prism Glass version. All four services passed health checks; the same tracked PIDs remained running. Project rollback checkpoint before this revision: `1348d44`. Implementation and tests: `df7409c`.

## Latest revision: a local model menu and a quieter chat

- **Chat and voice (`webui/index.html`, `webui/theme.css`, `webui/app.js`):** Removed the logo, Prism label, service-status strip, persistent ASR/mode footer and timing text in chat bubbles. Exported metrics and service checks still work. A floating glass composer now has one **+** button, an expanding message field and a round Send arrow. The native tools sheet contains Speak, Photo, Camera and Audio. Finish and Stop remain accessible when the sheet is closed. Camera and photo controls in voice now live in the image section, leaving the primary voice controls visible. Clearing chat preserves the camera and empty-state markup.
- **Local model picker:** Tap the current model at the top. LFM2-1.2B is the existing conversation model on 8080; SmolVLM2-500M is the existing photo specialist on 8081. Choosing a model sends nothing. Vision without a photo prompts for an image instead of silently using text. Choosing Text again routes the next question back to LFM2. No weights, native binaries, context settings, APIs, or credentials were added or changed.
- **Visual reference:** The supplied glass design board informed the light rims, translucency and highlights. `webui/glass-art.webp` is a 66,500-byte, 960×540 derivative of the supplied abstract glass wallpaper, bundled locally. The wallpaper was not uploaded or modified in place. Check redistribution rights or substitute original art before public release. The interaction reference was the plus menu documented in [ChatGPT](https://help.openai.com/en/articles/8555545-uploading-files-and-audio-to-chatgpt) and [Claude](https://support.claude.com/en/articles/8241126-upload-files-to-claude); the app uses neither service.
- **Testing:** 35/35 frontend regressions pass, including local endpoint selection with mocked responses and Finish while tools are closed. In real Android Chrome, 42/42 layout cases and 14/14 modal checks pass over seven sizes. Both local options were selected and their UI states verified; no model generation, microphone, gallery picker or physical keyboard retest ran. Saved transcript and timing storage were unchanged. Page/viewport restored; Wi-Fi on, mobile data off, airplane mode off throughout the UI check. The earlier partial voice acceptance and CPU-only limitations still apply.
- **Preview:** `review/liquid-ui-preview.webp` shows chat, tools and the model picker rendered by isolated desktop Chrome at a phone viewport; it is not a physical phone screenshot. No personal conversation or device screen was captured.
- **Deployment:** `tools/phone.ps1` staged and verified nine files, adding `webui/glass-art.webp` to the prior eight-file deployment. The manifest in `review/deployment.json` contains each SHA-256. Phone rollback copies for this deployment: `/data/local/tmp/v70ai/.backups/7c271f2bfdaab1c6`. `tools/verify-delivery.mjs` checks all source hashes, tests, report references and the unchanged launcher. If reverting to before the revision, use Git checkpoint `1348d44`; the most recent phone backup is an intermediate liquid-glass build.
- **Corrected recommendation:** `MODEL_TEST_PLAN.md` now describes multiple local engines in one app, not cloud providers. Keep the current two roles, then test Qwen3-4B-Instruct-2507 at 2K–4K as a candidate for a stronger text tier. It was not installed or benchmarked here. The original model-specific context/RAM estimates remain in the guide.

The sections below preserve the repair history and previous design checkpoints; where a historical result differs, the revision above is current.

## Backup and rollback checkpoints

Before implementation, the entire original folder was copied to `D:\Local LLM Backups\before-fixes-20261213-1812`. All **6,478 files**, totaling **6,145,182,850 bytes**, matched their copies by SHA-256. The backup contains `BACKUP_VERIFIED.json`, `backup-manifest.json`, and `backup-copy.log`.

Git baseline: `21a402a37c2a149428913d01f3c342691c23990a`. Weights, vendor checkouts, native binaries, logs, and private phone captures are excluded from Git but covered by the full pre-edit backup. The original deployed launcher, UI, and TTS jar were also pulled to `review/phone-before`.

| Commit | Checkpoint |
|---|---|
| `597490f` | Owned frontend requests; settled audio cancellation; HTTP/SSE errors; sentence queue; explicit image intent; local voice stage instrumentation. |
| `373e4dc` | Bounded POST Piper server, Android build helper, and initial backend tests. |
| `27c72d9` | Hash-verified downloads, staged deployment, readiness deadlines, project PID lifecycle, and line-ending rules. |
| `098fe8d` | Pinned local Whisper build/fetch tooling and isolated Vulkan experiment. |
| `c79ad7a` | ASR Stop/error controls, persisted timing evidence, split-decimal fix, corrected Whisper flags, measured faster Piper default. |
| `10eee8c` | Real-phone-browser CORS fix: accept valid loopback origins with ports; implicit UTF-8 text/plain; fourth backend regression. |
| `ef96648` | Bounded phone/browser audit tools, updated verifier, final 20-test regression proof, actual offline CPU/vision timings and deployment manifest. |
| `1bda1a1` | Clean UTF-8 host-test runner and actual exit-code summary; closed test pipes; explicitly labeled browser-fixture stage summary. |
| `329da10` | Save the earlier results after Ahmed deferred live testing at19:26. |
| `5ebbe5b` | Fix voice-screen image controls and photo-versus-camera priority; expand to25 frontend regressions; preserve the stopped live microphone summary. |
| `6e27372` | Closed partial voice test and final pre-redesign checkpoint. |
| `5a59d2d` | First away-shirt UI,31 regressions and42 layout cases. Ahmed subsequently rejected its cream/red/gold visual theme. |
| `eed8b0f` | Final red/orange/yellow Prism Glass UI and Gemini-style voice screen;32 regressions and42 phone-Chrome layout cases pass. |
| `334fa0b` | Sourced local-model recommendations, cloud-selector opinion, reproducible context-cache estimates, actual phone memory snapshot, and delivery verifier. |

No replacement text/vision LLM was downloaded or deployed. No APK work was started. Cellular-call answering is out of scope; the visible UI now says **Voice Session**. Some internal `Call` function names remain for compatibility, but they control only the owner's browser voice session.

## Files changed and why

| Files | Changes and tests | Result / remaining limits |
|---|---|---|
| `webui/index.html` | Remove old inline engine, use separate scripts, expose selected-image/text controls, local-ASR status, transcript/timing exports, human-heard marker, and honest labels. | Actual phone Chrome loads the page and both scripts without JavaScript exceptions. |
| `webui/app.js` | Per-turn controller/ownership; cancel-and-replace; exactly-once playback settlement; bounded serial POST TTS; checked HTTP/content types; timed health checks; explicit image selection/follow-ups; local transcript save/delete/export. | Original four reproduced defects now pass regression tests. Camera preview alone stays on the text model. |
| `webui/app.js` — speech | Local WebAudio PCM capture; RMS speech activity threshold; 700 ms silence endpoint; 20 s capture cap; 16 kHz WAV; local Whisper multipart POST; visible ASR failures; Stop rejects stale transcripts. No browser recognition or system-TTS fallback. | Actual microphone input worked for15 recorded turns with both radios OFF;13 reached software playback. The20-turn human-heard criterion remains incomplete. RMS endpointing is a simple VAD estimate, not a learned noise-robust detector. |
| `webui/app.js` — evidence | Persist/export timing records; keep playback onset separate from a first-valid human heard tap. | Tests verify tap eligibility/once-only recording and local timing save/restore. Human tap includes reaction time. |
| `webui/app.js`; `webui/index.html` — images | Add selected-photo preview, Ask about image, Ask camera frame, Text mode, and Remove image to the voice screen. A gallery photo takes precedence over camera preview; only the fresh-camera action replaces it. Missing-image actions do not arm vision. | Five new positive regressions pass. UI correction deployed and reloaded successfully. Full gallery-picker/image-inference workflow was not retested after Ahmed ended live testing. |
| `webui/core.js` | Shared SSE/UTF-8 parser, pair-preserving conservative character/token context budget, sentence chunker with length/time fallback and split-decimal handling, resampler/WAV encoder. | **32/32** total frontend regressions in `review/frontend-regression-results.json`. Context cost is an estimate, not an embedded tokenizer. |
| `multimodel/TtsServer.java` | Bounded request line/headers/body/text; POST UTF-8 text/plain plus GET compatibility; single bounded synthesis executor; bounded connections; responsive health; 429 overload; loopback CORS origins including ports; `TTS_THREADS`; mock mode. | **4/4** host integration tests. Native Android jar built and actual Chrome POST/playback passed. A synthesis already executing inside JNI cannot be preempted; Stop cancels client work/output, not native compute already underway. |
| `tools/build-tts.ps1` | Compile release11 classes, package classes jar for d8, use Android35 library, verify candidate dex jar before replacing deployment artifact. | Final Android jar **20,892 bytes**, with `classes.dex`. Existing JDK/SDK only. |
| `tools/download_asset.py`; `models/download_models.py`; `models/fast_dl.py`; `multimodel/download_multimodel.py` | Relative/configurable paths, `.part`, validated range responses, hash required, atomic completion, guarded entry points. Fix EOF for responses without Content-Length. | **7/7** localhost fixtures: missing pin, complete-file verification, ignored Range, interrupted resume, wrong range, hash mismatch, lengthless response. No LLM download was run. |
| `tools/phone.ps1`; `start_phone_ai.bat`; `stop_phone_ai.bat`; `start_on_phone.sh`; `.gitattributes` | Separate deploy/start; eight-file allowlist including `theme.css`; staged SHA-256 verification; old phone copies; content build ID; startup health deadline; dynamically selected single device; ADB port5038; tracked project PIDs; no broad process kills; configurable TTS mask; LF shell files. | Actual repeated deployments/restarts and four-service health gate pass. Startup correctly failed before the unsupported Whisper argument was removed. Final native Piper thread check: all **20 observed threads allowed CPUs4–7**. |
| `tools/build-asr.ps1`; `tools/fetch-asr.mjs`; `review/asr-asset.json` | Pinned whisper.cpp source; authoritative model hash verification; ARM64 static CPU build; use existing SDK; Node fetcher replaces broken isolated-Python fetch path. | Native ASR build and actual phone inference pass. Source commit `c331e9ca30b539cb5104150cabd654b6d6cd011c`; tiny.en size77,704,715 bytes. |
| `tools/try-vulkan.ps1` | Separate candidate build directory; preserve working CPU binary; intended encoder-only comparison with LLM layers on CPU. | Configure blocked by missing SPIRV-Headers package. No GPU phone benchmark or speedup claim. |
| `verify_multimodel.py`; `tools/phone-audit.mjs`; `tools/phone-browser.mjs` | Replace hard-coded forwards/paths and non-streamed latency labels. Own temporary forwards; fail health checks; record network state; measure SSE stages; controlled affinity A/B; separate fresh/cache vision; actual Chrome smoke/fixture checks. | Browser live collector ran20:06–20:16 and stopped at its ten-minute deadline. All40 radio-state samples were offline; initial network settings were restored. No further live round was started after the user's stop instruction. |
| `tools/summarize-live.mjs`; `review/live-voice-summary.json` | Reproducible per-turn stage deltas and sample-counted median/p90/range statistics from actual phone microphone records. |15 microphone turns,14 first-text timestamps,13 playback timestamps,5 delayed heard taps. Missing or delayed evidence is preserved, not fabricated. |
| `review/frontend-regression.mjs`; `review/tts-server-tests.py`; `review/tooling-tests.py` | Positive regressions, backend/mock HTTP checks, downloader fixture server. | **32 + 4 + 7 pass**. These counts are software tests, **not 20 live voice turns**. |
| `tools/test-host.mjs`; `review/host-test-results.json` | Run the installed host Python with explicit subprocess status and clean UTF-8 logs. | Final actual exit codes0 for both suites: 4 Piper tests, 7 downloader tests. |
| `tools/integrate-ui.mjs`; `tools/harden-asr-ui.mjs`; `review/*-change-notes.md` | Saved migration/patch helpers and initial agent notes. | Main final status is this work log; initial notes retain earlier tool limitations that were subsequently resolved. |

The old `verify_multimodel.py` now delegates to the bounded Node audit instead of assuming fixed host ports or continuing after exhausted health retries. Personal recordings, page captures, and browser transcripts remain outside Git under ignored `review/phone` and `review/recordings`.

## Actual phone measurements

All benchmark cases below recorded **Wi-Fi OFF, mobile data OFF, airplane mode OFF** during the test. Each helper restored the initial **Wi-Fi ON, mobile data OFF, airplane mode OFF** afterward. Final settings were checked again at18:48.

### Piper big versus little cores

Fixed phrase, two synthesis threads, four blocks in **big → little → little → big** order. Each block has a warmup excluded from the measurements. There are six measurements for each mask/load combination, 24 measured requests total. Every existing native TTS thread was assigned the test mask and its allowed CPU list recorded.

| TTS placement | Competing text generation | Median synthesis | Median competing LLM total |
|---|---|---:|---:|
| Big cores4–7, `f0` | No | **0.598 s** | — |
| Little cores0–3, `0f` | No | **2.608 s** | — |
| Big cores4–7, `f0` | Yes | **1.505 s** | 3.726 s |
| Little cores0–3, `0f` | Yes | **3.677 s** | 2.430 s |

Little cores freed big-core capacity for generation, but delayed first speech substantially. **Final default remains `TTS_MASK=f0`, `TTS_THREADS=2`.** The little-core option is retained for later power/throughput experiments. This was a bounded latency A/B, not a battery or sustained thermal study. Raw evidence: `review/phone-affinity-results.json`.

### Fresh versus cached image

Same existing screenshot, resized to144×320 pixels, same prompt and CPU service. The app name in the image is Mamoon AI; both answers identified it correctly.

| Case | First text | Total API time | Cached tokens | Newly processed tokens |
|---|---:|---:|---:|---:|
| Fresh image | **27.779 s** | **27.895 s** | 0 | 158 |
| Identical cached repeat | **0.063 s** | **0.173 s** | 157 | 1 |

Fresh prompt processing consumed27.711 s. Fast repeated-image results do not represent camera-frame speed. Raw evidence: `review/phone-vision-results.json`.

### Actual browser ASR-to-playback fixture

The phone generated prerecorded Piper speech saying “What is two plus two?”, decoded/resampled it in Chrome, and sent it to local Whisper. The real frontend then ran LFM2 and played Piper through WebAudio. The answer was “Two plus two equals four.” No browser/system recognition fallback was used.

| Stage | Elapsed from **fixture upload start** |
|---|---:|
| Local ASR done | **1.175 s** |
| First streamed text | **1.459 s** |
| First sentence ready | **1.765 s** |
| First audio rendered by WebAudio | **2.179 s** |
| First audio heard by a person | **Not measured** |

This is one prerecorded-input integration check, not speech-end latency or a live microphone test. AudioContext's output-latency estimate was113 ms; it is not a physical speaker measurement. Evidence: `review/phone/browser-fixture.json` and `review/browser-stage-summary.json`.

The repaired actual-browser text-only check reached software playback at2.047 s after request start. A separate offline API check returned first text in0.508 s for `19 + 23` and0.214 s for the capital of Egypt; those use shorter API prompts and are not equivalent to voice latency. `review/phone-basic-results.json` also records oversized Piper input rejected with HTTP413 and health responding in10.4 ms during synthesis.

### Correctness remains a separate limit

The browser prompt “What is nineteen plus twenty three?” produced **“thirty two”**, incorrectly, twice. The digit-form API prompt produced42. The source fixes did not make this small LLM generally reliable at arithmetic or facts. Do not use the latency measurements as a quality score. No new LLM or silent answer rewriting was introduced to hide this failure.

## Live voice acceptance — partial results, test stopped

Ahmed initially deferred at19:26, then resumed at20:04. The four services had stopped in the interim; their existing tracked launcher restarted them and all four health checks passed before the live run. The human-operated collector ran20:06–20:16, reached its ten-minute deadline, exited with code1 because20 fully marked turns were not achieved, and restored Wi-Fi. Ahmed then instructed “finish the test now”; no further microphone round was started.

The collector captured17 new turns: **15 microphone turns and2 non-microphone turns**. All15 microphone turns reached ASR completion,14 have first-text timestamps,13 have software playback timestamps, and5 have human heard-button taps. Two voice turns are incomplete at the audio stage. The saved metrics do not fully distinguish interruption from other incomplete paths, so these are not automatically classified as server failures.

Elapsed times below use the **last RMS-VAD speech sample** as the baseline, including about0.72 s median silence endpointing delay:

| Stage | Measured turns | Median | p90 | Range |
|---|---:|---:|---:|---:|
| ASR done |15| **2.144 s** |2.645 s|2.007–2.879 s|
| First text |14| **2.633 s** |3.490 s|2.365–16.689 s|
| First sentence ready |13| **3.507 s** |4.154 s|2.892–4.215 s|
| First audio rendered |13| **4.795 s** |5.286 s|3.950–5.422 s|
| Human heard-button tap |5|15.365 s|17.173 s|10.940–18.327 s|

The five heard taps occurred **6.99–13.37 seconds after software playback started**. They confirm that the user heard replies, but are too delayed to represent precise first-audio-heard latency. No assumed reaction delay was subtracted, and software playback was not relabeled as physically heard audio. The20-turn acceptance criterion remains unmet; the test is now closed at the user's request rather than repeatedly asking for more participation.

All **40 recorded network samples** showed Wi-Fi OFF and mobile data OFF; airplane mode remained OFF. The helper restored the original Wi-Fi ON / mobile data OFF state, and ADB rechecked it afterward. Raw preserved record: `review/phone/browser-live-20261213-2006.json`. Summary and individual stage rows: `review/live-voice-summary.json`.

### Image-send issue found after the test

The voice screen had a photo picker but no explicit image-send action; the attachment preview/action was hidden in the chat view. In addition, the old explicit-image path preferred a new camera frame over a selected gallery photo. The correction adds visible voice-screen image controls and photo feedback, prioritizes the selected photo, and gives a separate **Ask camera frame** action for deliberate fresh captures. Ordinary text questions still do not auto-route to vision just because the camera is open.

The five new image regressions pass, bringing the suite to25/25. The updated UI was deployed and reloaded without script exceptions; there was no new live voice round or full image-inference retest after Ahmed asked to end testing. His observation that the camera model seemed better is retained as user feedback, not a quantified quality comparison. The text model's weak answers remain a model-quality limitation, not something GPU acceleration would repair.

## Deployment and integrity

Previous Prism Glass deployment: **`e9a61a7e441df14f`**, deployed at about21:18 with the final Prism Glass theme. All four `/health` endpoints returned HTTP200 and the actual Chrome layout audit passed. The tracked service PIDs remained7200/7202/7204/7205 throughout these cosmetic deployments; no inference-service restart occurred. The earlier live voice run used build`f65d6c18ea16e3ea`; its measurements are not relabeled as results from the later UI correction. Services bind to phone loopback only: text/UI8080, vision8081, Piper8082, Whisper8083.

| Local source | Phone target under `/data/local/tmp/v70ai/` |
|---|---|
| `start_on_phone.sh` | `start.sh` |
| `webui/index.html` | `webui/index.html` |
| `webui/theme.css` | `webui/theme.css` |
| `webui/glass-art.webp` | `webui/glass-art.webp` |
| `webui/core.js` | `webui/core.js` |
| `webui/app.js` | `webui/app.js` |
| `multimodel/tts_server.jar` | `tts/tts_server.jar` |
| `whisper.cpp/build-android/bin/whisper-server-stripped` | `whisper-server` |
| `asr/ggml-tiny.en.bin` | `asr/ggml-tiny.en.bin` |

All eight files were SHA-256 verified on the phone before replacement. All hashes and source paths are in `review/deployment.json`; `tools/verify-delivery.mjs` compares the final local sources against this manifest. The launcher, TTS jar, and ASR assets were unchanged in the UI stage. Earlier repair hashes had also been read back at18:48. Existing `llama-server`, text/vision weights, projector, JNI libraries, and Piper voice assets were untouched. The build ID is generated metadata in `build-id.txt`; tracked runtime PID files and logs are generated by startup. A temporary accessibility dump `ui-audit.xml` was created for local inspection, not used as application code.

Phone rollback copies are under `/data/local/tmp/v70ai/.backups/<build-id>/`. Each directory contains only files that existed before that deployment; the first new build did not have old `app.js`, `core.js`, or ASR files to copy. To restore the pre-repair phone application, first stop the tracked repaired services, then restore the pulled files in `review/phone-before` or the original full backup's deployment assets and restart the original launcher. Do not assume the latest phone backup is the original version.

Useful commands from the project folder:

```powershell
.\tools\phone.ps1 -Action Deploy    # explicit copy; does not start
.\tools\phone.ps1 -Action Start     # readiness gate and build ID
.\tools\phone.ps1 -Action Status
.\tools\phone.ps1 -Action Stop      # project-owned tracked processes only
& 'D:\Program Files\nodejs\node.exe' .\review\frontend-regression.mjs
& 'D:\Program Files\nodejs\node.exe' .\tools\test-host.mjs
& 'D:\Program Files\nodejs\node.exe' .\tools\phone-audit.mjs basic --offline
```

The scripts default to this computer's installed ADB/Node locations, with parameters/environment overrides; they do not silently write to the copied Manus Edition folder. Android builds may require host execution because the local isolated terminal cannot execute installed SDK binaries. No Windows Administrator privileges or global installation were needed.

## Bugs found during real integration

- The first Whisper start used CLI-only `-nc`, which the pinned server rejects. The health gate reported port8083 unavailable. Removed the flag and reran startup successfully.
- Initial Windows Start-Process exit-code capture returned an unset code for successful ADB output. Replaced it with explicit .NET process creation, bounded waiting, captured streams, and disposal.
- Host-only Piper tests missed browser Origin ports. Actual Chrome speech failed with “Failed to fetch.” Added URI-based loopback validation, a matching host regression, rebuilt/deployed the jar, and reran actual browser playback successfully.
- Added a real ignored-Range HTTP200 fixture and a lengthless-response test; fixed the latter's EOF handling rather than accepting size-only completion.
- Added ASR busy-state Stop, stale transcript rejection, error evidence, locally persisted timings, and split-token decimal coverage after inspecting the first integration path.

## Unfinished work and risks

1. The20-turn live acceptance target was not met:15 microphone turns,13 audio-rendered turns,5 delayed heard taps. Testing is stopped at Ahmed's request; precise first-heard proof remains incomplete.
2. Vulkan encoder-only performance was **not measured**. Configure failed on missing `SPIRV-HeadersConfig.cmake`; source additionally requires a native host C/C++ compiler for shader generation, and none was found in the initial toolchain inspection. CPU inference remains intact. No global toolchain/driver install was attempted.
3. English on-device OCR → text-model routing remains a next app-stage feature. It was not implemented by silently adding another model/runtime in this ASR-only build session. Fresh-image CPU latency remains about28 seconds.
4. Transcripts/timing records are browser-local storage, not encrypted durable notes or retrieval memory. There is no secretary action/tool system. Context budgeting is conservative and approximate; visual follow-ups retain the image but are not full multimodal dialogue memory.
5. No long-duration thermal, battery, noisy-microphone, echo, or Arabic acceptance suite has been run. Short English replies remain the intended scope. Local-only processing is implemented; model accuracy still needs task-specific acceptance.
6. Prototype loopback endpoints are not authenticated production APIs. The broader API-key/security redesign was deferred as requested. The final app should use in-app model calls rather than exposing these HTTP prototype services.
7. The image correction passes code-level regressions and UI reload, but the user's full gallery picker/send workflow needs a later targeted check if the problem persists. No replacement LLM has been introduced; accuracy improvements require a separate model/tool evaluation.

## RAM, CPU, and GPU — current state

**Inference does not use the GPU.** The installed llama-server is the CPU build at commit`0bc838c`; Whisper is also built for CPU and launched with no GPU, and Piper uses CPU synthesis. Text and vision inference use four big cores4–7; Piper's final mask is also4–7 with two synthesis threads. These services share those cores rather than each receiving a separate set of four.

The phone's RAM holds model weights, caches, and working buffers; RAM is storage for active computation, not a compute engine. A mobile GPU can potentially accelerate supported tensor operations, especially vision encoding, but requires a compatible backend and does not automatically make every small model faster. The planned encoder-only Vulkan build was blocked before deployment, so there is no measured GPU speedup on this phone. It would be a latency experiment, not a fix for weak reasoning or factual errors.


## Earlier Prism Glass redesign and proof

Ahmed first requested Spain away-shirt inspiration, then explicitly rejected the cream theme and requested **red/orange/yellow triangles with the old glassy Gemini-style voice design**. The final version follows that latest instruction.

| Files / checkpoint | Final change and reason | Proof / remaining limit |
|---|---|---|
| `webui/index.html`, `webui/theme.css` — `eed8b0f` | Dark translucent surfaces, warm triangular facets, floating glass voice header, centered triangular emblem, open response canvas, warm aurora, rounded glass dock. Replace the rejected cream/card-heavy voice look. |32/32 frontend regressions and42/42 actual Chrome geometry cases. Screenshots were skipped; no screenshot-based visual approval is claimed. |
| `webui/index.html`, `webui/theme.css` — `5a59d2d`, retained in `eed8b0f` | Separate scrolling conversation from stable header/composer/dock;44px minimum controls; wrapping; message+Send row plus four input tools; selected-image actions beside preview; collapsible advanced tools; safe areas and zoom. | Narrow and short-height cases pass. Short-height approximates keyboard space, not a physical keyboard test. No gallery-picker/inference acceptance rerun. |
| `webui/app.js` — `5a59d2d`, `eed8b0f` | Truthful Speak/Finish/Wait/Stop, Mute/Unmute and Audio/Quiet labels with aria state; shared image feedback; camera-container expansion; voice error panel; timer reset. UI identity is `prism-glass-20261213-v3`. | Original25 reliability checks retained, seven UI checks added. No model, context, launcher, or cloud-integration change. |
| `tools/phone-ui-layout.mjs`, `review/ui-layout-results.json` — `eed8b0f` | Scoped ADB/CDP geometry fixtures in the existing localhost tab. Check touch targets, visible-control intersections, text wrapping, pinned regions, and root bounds. |42/42 cases; zero script exceptions; no new inference records; page and viewport override restored; temporary forward removed. No screen capture or foreground switching. |
| `tools/phone.ps1`, `review/deployment.json` — `5a59d2d`, `eed8b0f` | Add offline theme.css to safe deployment; retain eight-file hashes and phone backups. | Final build e9a61a7e441df14f; all four services healthy without restart. |

Six states cover ordinary, long-text, and selected-image versions of chat and voice. Seven CSS viewports are the actual phone,320×640,360×740,412×892,320×360 short-height,640×360 landscape, and768×1024. They are stress sizes in one real Android Chrome instance, not seven physical devices.

The audit uses fractional visualViewport bounds instead of rounded innerWidth/innerHeight. Explicit closed-details child CSS prevents hidden content boxes without weakening intersection checks. The first glass audit detected decorative-aurora horizontal overflow; its width was constrained, and all42 cases passed on rerun.

During final UI checking, **Wi-Fi ON / mobile data OFF / airplane mode OFF** remained unchanged. No microphone, model generation, or acoustic measurement ran. Synthetic DOM samples were not saved as transcript or inference records. An earlier screenshot attempt captured the foreground app instead of the background assistant; those files are not UI proof and are not delivered. No further captures were made after Ahmed selected Skip phone screenshots.

Latest frontend proof is review/frontend-regression-results.json at about21:18. The full console output is saved in ignored review/frontend-final-console.log. Piper and downloader fixtures were rerun at about20:59; both subprocess exit codes are0 in review/host-test-results.json.

## Earlier model recommendations (superseded)

Checkpoint `334fa0b` saves **MODEL_TEST_PLAN.md**, with19 source references and a four-model shortlist: LFM2.5-1.2B, LFM3-1.7B, Qwen3.5-2B, and Qwen3-4B-Instruct-2507. It recommends one small local default plus an explicit optional Gemini/Claude selector, starting local voice at2K–4K. These are proposed trials, not installed integrations or phone model benchmarks.

The guide separates weight files, FP16 KV cache, and runtime overhead. It includes eight context lengths from2K to256K, model-specific attention dimensions, bounded-sliding/recurrent assumptions, and weights-plus-cache budgets. LFM2.5 above32K is marked beyond published support. tools/context-memory.mjs reproduces review/context-memory-estimates.json.

The actual read-only snapshot at about20:47 recorded **11.18 GiB physical RAM** and **4.35 GiB available**. Swap is separate, not additional physical RAM. No actual KV allocation was measured. Native contexts remain2,048 tokens and the approximate frontend1,300-token budget is unchanged.

The guide explains remote API context, costs, quotas, data handling, and why chat subscriptions do not provide unlimited external API usage. No replacement LLM was downloaded; no Gemini/Claude key or integration was added. tools/verify-delivery.mjs checks final test counts, source hashes, report references, and the exact launcher embedded earlier. tools/finalize-work-log.mjs applies these final documentation changes with guarded replacements; it does not alter source or phone services.

## Final deployed start.sh

The following is the exact final local `start_on_phone.sh`, deployed as `start.sh`:

```sh
#!/system/bin/sh
# Owner voice assistant only; no cellular-call functionality.
set -u
BASE=/data/local/tmp/v70ai
RUN="$BASE/run"
mkdir -p "$RUN"
[ -f "$BASE/runtime.env" ] && . "$BASE/runtime.env"
TTS_MASK=${TTS_MASK:-f0}
TTS_THREADS=${TTS_THREADS:-2}
BUILD_ID=$(cat "$BASE/build-id.txt" 2>/dev/null || echo unknown)
stop_one() {
  name="$1"; file="$RUN/$name.pid"
  [ -f "$file" ] || return 0
  pid=$(cat "$file")
  case "$pid" in ''|*[!0-9]*) echo "Invalid PID file: $name"; return 1;; esac
  if [ -r "/proc/$pid/cmdline" ]; then
    cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline")
    case "$cmd" in *"$BASE/"*) kill "$pid" 2>/dev/null || true;; *) echo "Refusing unrelated PID $pid ($name)"; return 1;; esac
    i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i+1)); done
    if kill -0 "$pid" 2>/dev/null; then
      cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null)
      case "$cmd" in *"$BASE/"*) kill -9 "$pid" 2>/dev/null || true;; esac
    fi
  fi
  rm -f "$file"
}
if [ "${1:-start}" = stop ]; then
  for name in voice vision tts asr; do stop_one "$name" || exit 1; done
  echo "Stopped this project's tracked processes. Build $BUILD_ID"
  exit 0
fi
if [ "${1:-start}" = status ]; then
  echo "Build $BUILD_ID; TTS mask=$TTS_MASK threads=$TTS_THREADS"
  for name in voice vision tts asr; do if [ -f "$RUN/$name.pid" ]; then pid=$(cat "$RUN/$name.pid"); if kill -0 "$pid" 2>/dev/null; then echo "$name PID $pid running"; else echo "$name PID $pid stopped"; fi; else echo "$name not tracked"; fi; done
  exit 0
fi
for name in voice vision tts asr; do stop_one "$name" || exit 1; done
setsid taskset f0 "$BASE/llama-server" -m "$BASE/models/lfm2-1.2b.gguf" --host 127.0.0.1 --port 8080 --path "$BASE/webui" -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on --temp 0.3 --min-p 0.15 --repeat-penalty 1.05 > "$BASE/voice_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/voice.pid"
setsid taskset f0 "$BASE/llama-server" -m "$BASE/models/smolvlm2-500m.gguf" --mmproj "$BASE/models/mmproj-smolvlm2-500m.gguf" --host 127.0.0.1 --port 8081 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on --image-min-tokens 64 --image-max-tokens 64 --temp 0.3 > "$BASE/vision_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/vision.pid"
setsid env CLASSPATH="$BASE/tts/tts_server.jar" LD_LIBRARY_PATH="$BASE/tts" TTS_THREADS="$TTS_THREADS" taskset "$TTS_MASK" /system/bin/app_process64 -Djava.library.path="$BASE/tts" "$BASE/tts" com.k2fsa.sherpa.onnx.TtsServer "$BASE/tts/piper" 8082 > "$BASE/tts.log" 2>&1 < /dev/null &
echo $! > "$RUN/tts.pid"
ASR_MODEL=${ASR_MODEL:-$BASE/asr/ggml-base.en-q5_1.bin}
[ -f "$ASR_MODEL" ] || ASR_MODEL="$BASE/asr/ggml-tiny.en.bin"
if [ -x "$BASE/whisper-server" ] && [ -f "$ASR_MODEL" ]; then
  setsid taskset f0 "$BASE/whisper-server" -m "$ASR_MODEL" --host 127.0.0.1 --port 8083 -t 4 -l en -ng -nt -bo 1 -bs 1 > "$BASE/asr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/asr.pid"
else
  echo 'Local ASR assets absent; voice input disabled, no remote fallback.'
fi
echo "Launched build $BUILD_ID; waiting for health is the host launcher's responsibility."
```

## Implementation source pins

Whisper source: https://github.com/ggml-org/whisper.cpp/commit/c331e9ca30b539cb5104150cabd654b6d6cd011c . Model repository revision: `5359861c739e955e79d9a303bcbc70fb988958b1` in `ggerganov/whisper.cpp`. The authoritative model SHA-256 is `921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f`, retained in `review/asr-asset.json` and verified before phone deployment. Server API documentation: https://github.com/ggml-org/whisper.cpp/tree/master/examples/server .


## Authorized Qwen trials and MoE/TTS recommendations — 13 December, 22:15–22:54

Ahmed authorized Qwen3-4B, then added Qwen3.5-2B at 22:25. This overrides the earlier no-new-LLM restriction only for these two candidates. Work stayed in the original D:\Local LLM folder. No APK, other MoE/TTS weights, cloud inference, UI rewrite, phone screenshots, or renewed human microphone acceptance was performed. The verified full backup and Git checkpoint 4d4564a remain available.

| Commit | Changes and reason | Test/result |
|---|---|---|
| 12d8763 | Added isolated candidate harness, trusted Qwen pin and research notes. Port 8084, owned PID, safe staging/hash, original-service and network checks. | Syntax check and 35/35 frontend regression passed. |
| 96713ad | Added --qwen35 with independent paths and evidence, non-thinking request and no projector. | Syntax check passed; original app untouched. |
| cac0ea4 | Added LOCAL_MOE_AND_VOICES.md and second candidate pin. | Verified official model cards and documented ARM64 Android engine routes. |
| 4a3e740 | Added bounded ADB startup retries and preservation of completed replies through telemetry failures; added summarizer. | Successful Qwen3.5 retry; interrupted attempt retained separately. |
| 3028439 | Added QWEN_PHONE_TRIAL.md, updated MODEL_TEST_PLAN.md, raw records, summary, runtime logs, numeric-TTS diagnostic and this entry. | Both complete trials and preservation checks passed. |

### Files deployed in this step

Only these two authorized weight files were pushed. The existing safe downloader used pinned HF LFS digests, HTTP range validation, streaming hashes and atomic rename. Phone staging used .part files and a second SHA-256/size verification before rename. Downloads finished around 22:39 and 22:40. The older Qwen3VL host file was not substituted.

| Phone file | Verified bytes | Revision | SHA-256 |
|---|---:|---|---|
| /data/local/tmp/v70ai/experiments/qwen3-4b/Qwen3-4B-Instruct-2507-Q4_K_M.gguf | 2,497,281,120 | a06e946bb6b655725eafa393f4a9745d460374c9 | 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597 |
| /data/local/tmp/v70ai/experiments/qwen35-2b/Qwen3.5-2B-Q4_K_M.gguf | 1,280,835,840 | f6d5376be1edb4d416d56da11e5397a961aca8ae | aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223 |

Each experiment folder contains phone-generated qwen-2048.log and qwen-4096.log. Owned run.pid files were removed after cleanup. No candidate binary or launcher was pushed. Neither candidate remains loaded or appears in the picker. The normal start.sh remains exactly the full final code block above, with no original-service restart or settings change.

### Actual phone results

Both candidates loaded in the working Android aarch64 CPU runtime, 1.1.1-dev, commit 0bc838c. Settings: four CPU/batch threads on cores 4–7, one slot, flash attention on, no GPU offload, no image projector. Each trial contained eight Qwen and eight matched LFM2 requests at 2K, then three Qwen requests at 4K. Requests were sequential/interleaved with cache disabled, 96-token output cap, temperature 0.3, min-p 0.15, repetition penalty 1.05 and seed 42. Wi-Fi/mobile data were OFF/OFF during successful inference; restored ON/OFF, airplane OFF.

| 2K model | Median first text | Median complete answer | Median generation |
|---|---:|---:|---:|
| Qwen3-4B | 2.060 s | 3.347 s | 5.90 tokens/s |
| Matched LFM2 | 0.697 s | 1.220 s | 20.32 tokens/s |
| Qwen3.5-2B | 1.081 s | 1.648 s | 11.17 tokens/s |
| Matched LFM2 | 0.659 s | 1.125 s | 20.63 tokens/s |

Both Qwens correctly returned 42 for spoken/numeric 19+23 and Yes for the blue-box logic question. LFM2 repeated thirty-two and No. All returned correct short Arabic capital answers. The extraction prompt's person field was ambiguous, so its stored expected Sara is not used for a content score; both Qwens returned plain JSON while LFM2 added Markdown fences.

Measured candidate high-water RSS: Qwen3-4B about 4.97 GiB at 2K and 5.26 GiB at 4K; Qwen3.5 about 2.72 GiB and 2.57 GiB. The latter 4K figure used fewer tasks and does not establish lower memory at larger context. Minimum sampled available phone RAM was 3.18 GiB and 4.74 GiB, respectively. Qwen3-4B process swap reached about 264 MiB; Qwen3.5 sampled process swap was zero. Fresh-process 2K health times were 6.788 s and 3.412 s. Recently hashed files could be cached; these are not uncached-disk, sustained thermal, or long-context benchmarks.

The first Qwen3.5 attempt failed on host ADB daemon startup after successful model load, with zero completed records. It is retained as review/qwen35-attempt1-phone-results.json; the retry is the successful comparison. An initial sandbox Python launch was denied and an initial PowerShell launcher stopped on harmless ADB startup stderr; neither supplied benchmark results. The existing downloader succeeded as the current non-admin Windows user, and native exit codes were handled explicitly.

Both successful trials preserved original PIDs 7200/7202/7204/7205. All four original health checks returned HTTP 200 afterward. Phone hashes for the launcher and five UI assets matched before/after. The UI build remains 7c271f2bfdaab1c6. No browser transcript or timing storage was edited.

### Voice limitation and remaining work

On the capital question, request to Piper WAV-ready was 3.442 s for Qwen3-4B and 1.975 s for Qwen3.5, single API examples only. Arithmetic voice attempts returned HTTP 500 invalid audio output. The follow-up diagnostic reproduced failure for bare 42 and 19 + 23 = 42; Forty two. and Nineteen plus twenty three equals forty two. returned valid WAVs. A sentence fallback also emitted the incomplete expression 19 + 23 = before the last number. Spoken-answer instructions, deterministic number/operator normalization, and avoiding partial-expression chunks are needed before voice integration. No acoustic playback or microphone test occurred. The old partial 15-turn human record and unfinished 20-turn criterion remain unchanged.

Qwen3.5-2B is the preferred next balanced text integration; Qwen3-4B is optional for harder prompts at greater wait. Keep inactive engines on disk and show loading state. Granite 3.1 3B-A800M is the first practical MoE candidate, with 1B-A400M as a smaller option. Kokoro INT8 is the first English voice alternative, Kitten Nano 0.8 INT8 the compact alternative, and Nabra 82M INT8 the MSA Arabic option. These recommendations were not installed.

Final proof: fresh 35/35 frontend regressions; earlier 42/42 geometry and 14/14 modal evidence retained and validated, not rerun or relabeled. The delivery verifier checks the nine existing deployed source hashes. Remaining work is candidate process switching/loading UX, harder and longer prompt tests, sustained CPU/thermal behavior, and spoken-number handling before voice switching.


## Qwen, Granite and local tools — 13 December 2026

This phase's checkpoints are `a197e35` (one-worker llama.cpp router and matched vision harness), `bbd99be` (glass UI controls, screen, tutor, search and vision trials), and `2ef9d4b` (exclusive Qwen switching and LFM2 retirement). The full pre-repair copy at `D:\Local LLM Backups\before-fixes-20261213-1812` passed SHA-256 verification for all 6,478 files. The final app deployment is `66505661f52d0a10`; per-file local/phone hashes, five service health results and restored phone state are in `review/upgrade-postflight.json`.

| Files | Reason for change | Test/result | Incomplete or risk |
|---|---|---|---|
| `runtime/llama-router`, `text-models.ini`, `start_on_phone.sh`, `webui/app.js`, `webui/core.js` | Build separate pinned llama.cpp router with subprocess support. Keep Qwen3.5-2B loaded and Qwen3-4B lazy, only one worker in memory; remove active LFM2. Normalize numeric replies before Piper. | Actual phone transitions among both Qwens. Each returned a valid WAV. All five health ports pass. Postflight confirms only `qwen35` loaded. | Repeated number-only arithmetic prompt returned `46` twice from 2B while 4B returned `42`. Both answered ordinary arithmetic correctly. Prompt-specific, not an overall model score. |
| `webui/index.html`, `webui/theme.css`, `webui/screen-tools.js`, `screen-companion/*`, `tools/build-screen.ps1` | Keep glass styling, group Camera/Screen/Speak/End in voice dock, move additional controls to sheets; add one-time screenshot path and optional native Android MediaProjection companion. | Current Android Chrome: 42/42 geometry, 14/14 dialogs. Downloaded companion digest matches signed APK. No private screenshot or capture permission. | Browser display capture is undefined on this device. Companion was built and download-verified, **not installed or capture-tested**. |
| `webui/app.js`, `webui/web-lookup.js`, `search-bridge/SearchBridge.java`, `search-bridge/lookup.jar`, `tools/phone-lookup-smoke.mjs` | Search Off by default, Auto/On controls, public Wikipedia and general web through Ollama HTTPS bridge. Send the explicit current question only. | Seven host lookup tests pass including public query. Isolated actual Android Chrome public Apollo 11 lookup → local Qwen returns the date. Bridge health 200, missing key 401, foreign origin 403. | No user key; authenticated general-web search not exercised. “I don't know” detection is heuristic. |
| `review/granite-phone-results.json`, `tools/phone-granite-trial.mjs`, pinned `models/granite-3.1-3b-a800m-instruct-Q4_K_M.gguf` | Actually stage, verify hash, load, benchmark eight serialized prompts, watch available memory and restore radios. | Offline phone: 6/7 unambiguous prompts right, one extraction ungraded, entailment prompt wrong. Median first text 0.799 s; complete answer 1.275 s; 25.89 tokens/s; 3.86 GiB peak RSS. Candidate stopped and port removed. | Small task set; fast but does not supersede Qwens. Weight remains outside active picker. |
| `review/vision-match-{smol,vl4,vl2}.json`, `tools/vision-match.mjs` | Matched two fixtures and questions across the existing SmolVLM2, Qwen3-VL-4B, and Qwen3.5-2B with its pinned matching image projector. | Offline new-image times: Smol 27.064/23.848 s; VL4 22.462/22.117 s; VL2 33.025/33.073 s. Both Qwens read the exact headline; all identify a river. Same-image/same-prompt repeat was separately recorded. | Not a live camera benchmark. Preserve Smol as deployed vision worker for RAM; recommend OCR as next English text-reading test. VL4 peaked at 4.62 GiB process RSS. |
| `VOICE_AND_TUTOR_OPTIONS.md`, `PHONE_UPGRADE_RESULTS.md` | Document voice options, tutor’s ASR/acoustic difference, actual on-device usage, citations and remaining risks. | Prior human trial remains visibly separate: 15 microphone turns, first-text median 2.633 s (14), software-rendered audio median 4.795 s (13). | No new mic turns. Earlier requested acceptance remains closed at 15/20. TTS alternatives are sourced suggestions, none was installed or timed. |

Fresh regression results: frontend 38/38; lookup 7/7. On-phone geometry 42/42 and modal checks 14/14. Final postflight validates all 15 deployed hashes; health 200 on ports 8080, 8081, 8082, 8083 and 8086. Existing vision/Piper/ASR PIDs remain 7202/7204/7205. Wi-Fi restored on; mobile data and airplane mode remain off. LFM2 is absent from the active host path and phone, with its hash in the verified full backup.

### Every file in final deployment

| Source → target | SHA-256 |
|---|---|
| `start_on_phone.sh` → `start.sh` | `6d92e9ae03226eae2cf66f79aaadc0e6e682d09d5e1815811e4dd637d86c1c4a` |
| `webui/index.html` → `webui/index.html` | `05ad8c2d22f28729f0db89c22357cfbf8383c9d524be6386fdabdc643de58026` |
| `webui/theme.css` → `webui/theme.css` | `fbedaaebed0adcc904319fd8f887306eb491aa037939ba94666110e85864a03f` |
| `webui/glass-art.webp` → `webui/glass-art.webp` | `df143ced87a0cc20174a0234ef5bf50415db7bc32714e66c2bf727a0d6cc98d4` |
| `webui/core.js` → `webui/core.js` | `e405724f1edbbb23520763b34a52edbbb64c8ff7ccd38c7552c30f85781b5714` |
| `webui/app.js` → `webui/app.js` | `8062eaf0e19f1a4f549a3d93a8ac30770cd9a039dfe318aea165856a105cfb3e` |
| `multimodel/tts_server.jar` → `tts/tts_server.jar` | `f1fa9bcf487185a40de9082860dfe3c7d149d63bf914125bfaa299a9feab756e` |
| `screen-companion/LocalScreenTutor.apk` → `webui/LocalScreenTutor.apk` | `fd917270d68a14488cdb71eede30d7029887f27f4bac94e6342fc7c6f381b59a` |
| `runtime/llama-router` → `llama-router` | `40f3b75516ce8e73ae394481c24d756187aa155c0786b67267906e6229fc61ff` |
| `search-bridge/lookup.jar` → `lookup.jar` | `51808701d6e6d9aeeaa6e1854c06ac1ed4d26d562a3b1c2b694416b1ea1e21bd` |
| `text-models.ini` → `text-models.ini` | `354776d44c84b6829441f7668626c46ce9f6800d8ed96eb59497add06bd9d7b5` |
| `webui/screen-tools.js` → `webui/screen-tools.js` | `fdf27069eccb73aa4391fb55fb4914be5cf641c1b9fc3e1c8826baae5d0f9e34` |
| `webui/web-lookup.js` → `webui/web-lookup.js` | `c9f684cbe552f8ed668ed0fb90dba58a21b28d4fea25bef0d826e20f8879f1cc` |
| `whisper.cpp/build-android/bin/whisper-server-stripped` → `whisper-server` | `d7ddebda6977b8d5d0e9ebb39b91a5dc7260378f3ad7a825d47e6d64d0288b9d` |
| `asr/ggml-tiny.en.bin` → `asr/ggml-tiny.en.bin` | `921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f` |

The timestamped verified full backup is the original-tree rollback. `review/deployment.json` records the immediate on-phone rollback map; the phone backup for build `66505661f52d0a10` is only the previous intermediate version, not the original. Keep downloaded Granite and vision experiment weights out of source commits.

### Exact `start_on_phone.sh` deployed as `/data/local/tmp/v70ai/start.sh`
```sh
#!/system/bin/sh
# Owner voice assistant only; no cellular-call functionality.
set -u
BASE=/data/local/tmp/v70ai
RUN="$BASE/run"
mkdir -p "$RUN"
[ -f "$BASE/runtime.env" ] && . "$BASE/runtime.env"
TTS_MASK=${TTS_MASK:-f0}
TTS_THREADS=${TTS_THREADS:-2}
BUILD_ID=$(cat "$BASE/build-id.txt" 2>/dev/null || echo unknown)
stop_one() {
  name="$1"; file="$RUN/$name.pid"
  [ -f "$file" ] || return 0
  pid=$(cat "$file")
  case "$pid" in ''|*[!0-9]*) echo "Invalid PID file: $name"; return 1;; esac
  if [ -r "/proc/$pid/cmdline" ]; then
    cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline")
    case "$cmd" in *"$BASE/"*|*"$BASE local.ahmed.lookup.SearchBridge"*) kill "$pid" 2>/dev/null || true;; *) echo "Refusing unrelated PID $pid ($name)"; return 1;; esac
    i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i+1)); done
    if kill -0 "$pid" 2>/dev/null; then
      cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null)
      case "$cmd" in *"$BASE/"*|*"$BASE local.ahmed.lookup.SearchBridge"*) kill -9 "$pid" 2>/dev/null || true;; esac
    fi
  fi
  rm -f "$file"
}
if [ "${1:-start}" = stop ]; then
  for name in voice vision tts asr lookup; do stop_one "$name" || exit 1; done
  echo "Stopped this project's tracked processes. Build $BUILD_ID"
  exit 0
fi
if [ "${1:-start}" = status ]; then
  echo "Build $BUILD_ID; TTS mask=$TTS_MASK threads=$TTS_THREADS"
  for name in voice vision tts asr lookup; do if [ -f "$RUN/$name.pid" ]; then pid=$(cat "$RUN/$name.pid"); if kill -0 "$pid" 2>/dev/null; then echo "$name PID $pid running"; else echo "$name PID $pid stopped"; fi; else echo "$name not tracked"; fi; done
  exit 0
fi
if [ ! -s "$BASE/text-models.ini" ] || [ ! -x "$BASE/llama-router" ] || [ ! -s "$BASE/lookup.jar" ]; then echo 'Missing Qwen model presets; unchanged.'; exit 1; fi
case "${1:-start}" in text-only) names='voice lookup';; start) names='voice vision tts asr lookup';; *) echo 'Usage: start.sh start|text-only|stop|status'; exit 2;; esac
for name in $names; do stop_one "$name" || exit 1; done
setsid taskset f0 "$BASE/llama-router" --offline --models-preset "$BASE/text-models.ini" --models-max 1 --host 127.0.0.1 --port 8080 --path "$BASE/webui" > "$BASE/voice_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/voice.pid"
setsid env CLASSPATH="$BASE/lookup.jar" /system/bin/app_process64 "$BASE/" local.ahmed.lookup.SearchBridge > "$BASE/lookup.log" 2>&1 < /dev/null &
echo $! > "$RUN/lookup.pid"
[ "${1:-start}" = text-only ] && exit 0
setsid taskset f0 "$BASE/llama-server" -m "$BASE/models/smolvlm2-500m.gguf" --mmproj "$BASE/models/mmproj-smolvlm2-500m.gguf" --host 127.0.0.1 --port 8081 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on --image-min-tokens 64 --image-max-tokens 64 --temp 0.3 > "$BASE/vision_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/vision.pid"
setsid env CLASSPATH="$BASE/tts/tts_server.jar" LD_LIBRARY_PATH="$BASE/tts" TTS_THREADS="$TTS_THREADS" taskset "$TTS_MASK" /system/bin/app_process64 -Djava.library.path="$BASE/tts" "$BASE/tts" com.k2fsa.sherpa.onnx.TtsServer "$BASE/tts/piper" 8082 > "$BASE/tts.log" 2>&1 < /dev/null &
echo $! > "$RUN/tts.pid"
ASR_MODEL=${ASR_MODEL:-$BASE/asr/ggml-base.en-q5_1.bin}
[ -f "$ASR_MODEL" ] || ASR_MODEL="$BASE/asr/ggml-tiny.en.bin"
if [ -x "$BASE/whisper-server" ] && [ -f "$ASR_MODEL" ]; then
  setsid taskset f0 "$BASE/whisper-server" -m "$ASR_MODEL" --host 127.0.0.1 --port 8083 -t 4 -l en -ng -nt -bo 1 -bs 1 > "$BASE/asr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/asr.pid"
else
  echo 'Local ASR assets absent; voice input disabled, no remote fallback.'
fi
echo "Launched build $BUILD_ID; waiting for health is the host launcher's responsibility."
```


## Antigravity completion: Full-FP32 Kokoro-82M, 5-model dual routers, installed Screen Companion, and offline E2E voice proof — 14 December 2026

Following Manus's credit cutoff after `66505661f52d0a10`, all five phone services were restarted and every remaining item from Ahmed's prompt was completed and verified live on `10JG3Q00CL00069` as deployed build **`a82b0d183b95d511`**:

1. **5-Model Dual `llama-router` Setup (`--models-max 1` per router, 0 MB idle bloat):**
   - Added `[granite]` (`Granite-3.1-3B-A800M-Instruct`, `Q4_K_M`, `25.89 tokens/s` MoE) to `text-models.ini` alongside `[qwen35]` (loaded default) and `[qwen4]` (lazy). Verified live 3-way switching (`qwen35 → granite → qwen4 → qwen35`) on `:8080` with single-model residency enforced at every step.
   - Created `vision-models.ini` and switched `:8081` in `start_on_phone.sh` from fixed `llama-server` to `llama-router --offline --models-preset "$BASE/vision-models.ini" --models-max 1`, exposing `[smolvlm2]` (loaded default, `0.94 GiB` RSS) and `[qwen3vl4b]` (lazy still-image specialist, `22.1 s` exact headline reader) in both the WebUI model picker and the native Android screen companion.
2. **Full Unquantized FP32 `Kokoro-82M` (`330 MB` ONNX, `24 kHz`) Installed & Benchmarked Live:**
   - Downloaded and SHA-256-verified `kokoro-en-v0_19.tar.bz2` (`912804855a04745fa77a30be545b3f9a5d15c4d66db00b88cbcd4921df605ac7`), extracted `model.onnx` (`330 MB`), `voices.bin` (`5.4 MB`), and `tokens.txt` to `/data/local/tmp/v70ai/tts/kokoro/`.
   - Upgraded `multimodel/TtsServer.java` (`tts_server.jar`) to hot-swap cleanly between `piper:0` (`piper-vits`, `22050 Hz`) and `kokoro:<sid>` (`kokoro-fp32`, `24000 Hz`, US/UK female & male speakers), calling `tts.release()` before loading the replacement engine so only one TTS model occupies RAM (`MemAvailable` recovered from `4.04 GB` back to `4.52 GB` on swap back to Piper).
   - Upgraded `webui/core.js` `normalizeSpeechText()` to expand ordinals (`1st` → `first`, `2nd` → `second`, `3rd` → `third`) and digit-letter model tags (`2B` → `two B`, `4B` → `four B`).
3. **Native Screen-Sharing Companion APK Upgraded & Installed on Phone:**
   - Upgraded `screen-companion/Main.java` with a `Qwen3-VL-4B` vs `SmolVLM2` toggle and a `"Speak answer aloud"` button (`POST http://127.0.0.1:8082/tts` → Android `AudioTrack`), rebuilt and v3-signed `screen-companion/LocalScreenTutor.apk`, installed it on the phone via ADB (`package:local.ahmed.screen`), and verified `FOREGROUND_SERVICE_MEDIA_PROJECTION` registration.
4. **100% Offline End-to-End Voice Call Pipeline Benchmarked & Radios Restored:**
   - With Wi-Fi and mobile data verified OFF (`wifi=0, mobileData=0`), ran `Whisper tiny.en (:8083) → Qwen3.5-2B (:8080) → Piper & Kokoro-82M FP32 (:8082)` in `review/final-phone-benchmarks.json`:
     - Warm Turn 2 (Piper): `1804.9 ms` Whisper ASR + `822.0 ms` Qwen3.5-2B first sentence (`204.9 ms` first token) + `411.0 ms` Piper WAV = **`3138.8 ms` (`3.14 s`)** total offline speech-end to WAV-ready (`1.80 s` audio).
     - Warm Turn 3 (Full FP32 Kokoro-82M Bella, 2 threads): `1807.8 ms` Whisper ASR + `812.1 ms` Qwen3.5-2B first sentence + `2914.1 ms` Kokoro-82M FP32 WAV = **`5636.6 ms` (`5.64 s`)** total offline speech-end to `24 kHz` WAV-ready (`1.87 s` audio); set `TTS_THREADS=4` in `/data/local/tmp/v70ai/runtime.env` afterward to utilize all 4 Cortex-A78 cores.
   - Restored Wi-Fi ON / mobile data OFF / airplane OFF (`wifi=1, mobileData=0, airplane=0`).
   - Final regression & audit counts: **41/41** frontend regressions, **4/4** TTS server tests, **7/7** downloader tests, **42/42** Android Chrome layout cases, **14/14** modal checks, and **16/16** deployed SHA-256 hashes verified.

## Removal of Qwen3-VL-4B — 15 December 2026

At Ahmed's request, Qwen3-VL-4B was removed: `chooseVision4B` button in `webui/index.html`, `qwen3vl4b` in `webui/app.js`, the `[qwen3vl4b]` preset in `vision-models.ini`, and the model checkbox in `screen-companion/Main.java` (APK rebuilt, v3-signed, reinstalled). `/data/local/tmp/v70ai/models/qwen3vl-4b.gguf` and `mmproj.gguf` were deleted from the phone; the host copies and the earlier benchmark JSON remain. The vision router now serves only SmolVLM2. Tests and verifiers were updated (`tools/remove-qwen3vl.mjs` applied the source edits). New deployed build: **`0d52aab243b3a031`** (see `review/deployment.json`). Frontend regressions: **41/41**.

Note: after a long idle period the phone's old service PIDs had been reused by an unrelated app; the launcher refused to kill them (correct). Only the stale PID files were removed before restarting.

## Qwen3-VL-4B as the automatic vision model â€” 15 December 2026

Ahmed reversed the previous removal: **SmolVLM2 removed, Qwen3-VL-4B is the only vision model and is not shown in the picker.** Changes: `vision-models.ini` (single `[qwen3vl4b]`, lazy, `sleep-idle-seconds = 180`), `webui/index.html` (no vision picker button; file input accepts video), `webui/app.js` (build `qwen-local-v7`; a selected photo is armed for the next question and consumed once sent; video file â†’ middle frame), `screen-companion/Main.java` (always `qwen3vl4b`). Weights re-pushed and SHA-256 verified (`66358cb1â€¦0a0a`, `30ba2c7dâ€¦d06d`); SmolVLM2 weights deleted from the phone. Deployed build **`4a68f8eab3baa360`**; frontend regressions **42/42**.

Bug fixed: after a photo was sent, the image stayed armed, so every later typed or spoken message was re-sent with the same photo (the DevFest answer repeated for "You are stupid"). The photo is now sent once; later messages go to the text model, and "Ask about image" re-asks about it.

## Gemini-style message actions, Voice Call voice picker, auto-hide photo bar, and key-free multi-source web search — 15 December 2026

Deployed build **`f4f5a44ccd110f44`** (`qwen-local-v8`):
- **Auto-hide photo bar:** sending a photo immediately clears and hides `#attachBar` (`clearAttachment()`).
- **Cleaned Tools modal (`#toolSheet`):** removed the Audio toggle (chat is quiet by default; tap any message's Listen button on demand), Tutor mode, old Voice engine dropdown, and Wikipedia/Ollama provider configuration. Kept 6 clean tiles: `Speak`, `Photo / Video`, `Camera`, `Screen`, `Web search: Off/Auto/On`, and `Thinking: Off/On`.
- **Voice engine picker inside Voice Call:** added `#voiceTrigger` and `#voiceSheet` inside `#callView` (matching the text tab's model picker) for instant switching between Piper Lessac and all 6 FP32 Kokoro-82M US/UK speakers, persisted in `localStorage`.
- **Gemini-style per-message action bar:** every assistant reply includes **Share**, **Copy**, **More options (`⋯`)** (`See thinking steps`, `View sources`, `Used <Model> model`), and a right-aligned **Listen (`🔊`)** speaker button. Removed `reasoning = off` from `text-models.ini` so `Qwen3.5-2B` streams real `reasoning_content` when Thinking is toggled On.
- **Multi-source key-free web search (`SearchBridge.java` + `webui/web-lookup.js`):** replaced the Ollama-key-locked bridge with parallel key-free queries across Bing News/Web RSS, Hacker News Algolia Search, and Wikipedia Reference extracts (up to 4 deduplicated HTTPS sources).
- Verification: **43/43** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, **16/16** deployed SHA-256 hashes, live multi-source lookup, and live delivery verifier passing.

## Video root-cause fixes: Zero-OOV 300k Kokoro/Piper lexicons, 2-ahead TTS prefetch, Codex 5-level reasoning slider, Tavily search, and reply timer — 16 December 2026

Analyzed both screen recordings (`video_20261215_231516.mp4` and `video_20261215_231553.mp4`) plus `tts.log` and `voice_llm.log`, then deployed build **`cb8321739b137333`** (`qwen-local-v9`):
- **Fixed Kokoro & Piper word skipping (`ZERO_OOV_SKIPPED`):**
  1. Installed official Kokoro Misaki US (`297,431` entries) and GB (`325,091` entries) lexicons and cross-enriched `piper/lexicon.txt` to `294,667` entries (`tools/enrich_lexicons.py`), adding missing English words (`or`, `her`, `recursively`, `unsalted`, `penne`, `dente`, `ml`) and custom names (`abdelazeem`, `devfest`, `qwen`, `kokoro`, `tavily`, `vivo`).
  2. Added `prepareTextForLexicon()` in `multimodel/TtsServer.java` to strip stray outer quotation marks (`'I'm`, `2026'`) that previously caused `six'` and `'I'm` to drop, split CamelCase (`DevFest` → `Dev Fest`), select `lexicon-gb-en.txt` for British speakers (`sid >= 7`), and decompose any unknown proper nouns into known subwords.
  3. Upgraded `webui/core.js` to expand common fractions (`1/2` → `one half`), culinary/tech units (`400g` → `four hundred grams`, `150ml` → `one hundred fifty milliliters`), comparisons (`>` → `greater than`), and prevent numbered list markers (`1.`, `2.`) from splitting sentences abruptly.
- **Fixed long Kokoro pauses (`processTtsQueue` & `splitForFastPlayback`):** added 2-sentence concurrent TTS prefetching so Sentence `N+1` synthesizes on the 4 big cores while Sentence `N` is playing on the speaker, plus clause-level splitting on long opening sentences.
- **Fixed Thinking `"Interrupted"` & added Codex-style Reasoning Effort Slider (`Off`, `Low`, `Medium`, `High`, `Extra High`):** wired native `llama-router` sampler-enforced `reasoning_budget_tokens` (`0 / 96 / 224 / 448 / 896`) with a Codex-styled slider card inside `#modelSheet`, raised chat `max_tokens` (`512–1408`), and replaced the blind 60-second wall-clock cutoff with a per-token activity watchdog (`45s` between tokens, `95s` initial load).
- **Tavily Search API + Per-Message Total Duration Timer:** configured `SearchBridge.java` to read `/data/local/tmp/v70ai/tavily.key` (gitignored locally, never committed) for Tavily web/Reddit/GitHub search with automatic multi-source fallback, and added the total response duration (`X.X s` until last token) right beside the `⋯` options button on every assistant reply.
- Verification: **44/44** frontend regressions, **4/4** TTS + **7/7** downloader tests, **42/42** Chrome layout cases, **14/14** modal checks, `ZERO_OOV_SKIPPED` in `tts.log`, and **16/16** phone SHA-256 hashes verified.

## Sub-second Voice Call pre-warming & KV-cache fix, conditional Codex reasoning UI, and Tavily synthesized search — 16 December 2026

Diagnosed the `22.0 s` Granite and `60+ s` Qwen voice turn delays plus the `"Doomsday movie"` search discrepancy from `/data/local/tmp/v70ai/voice_llm.log`, then deployed build **`781c43208361fff8`** (`qwen-local-v10`):
- **Sub-second / low-latency Voice Call (`22.0 s → 0.84 s` on Granite, `60+ s → 2.53 s` on Qwen3.5-2B):**
  1. Added debounced background model pre-warming (`warmSelectedModel` in `webui/app.js`) when picking a model so `llama-router` swaps GGUF weights and caches the system prompt in RAM *before* the user speaks, eliminating the `5–8 s` cold-swap delay on Turn 1.
  2. Separated Voice Call history into a compact rolling `voiceMessages` buffer (`260`-token budget, `SYSTEM_VOICE`, `max_tokens: 96`, direct non-thinking mode `useThink = false`) so voice turns never prefill `~975` tokens of prior long chat essays (`12.7 s` prefill eliminated).
  3. Made `payload[0]` (system prompt) 100% byte-immutable across `appendLookupToMessages()` so `llama.cpp` LCP KV-cache reuse stays active across turns, and always passed `reasoning_format: 'deepseek'` so empty `<think></think>` template tags are stripped in C++ and never spoken by TTS.
- **Conditional Codex Reasoning UI (`webui/index.html`, `webui/app.js`):**
  1. Removed `#thinkBtn` (`Reasoning: ...`) from `#toolSheet`, leaving 5 clean tool buttons (`Speak`, `Photo / Video`, `Camera`, `Screen`, `Web search`).
  2. Hid `#reasoningCard` inside `#modelSheet` whenever a direct-only model (`Qwen3-4B` or `Granite-3.1-3B`) is selected; the 5-level Codex Reasoning slider now renders exclusively for `Qwen3.5-2B`.
- **Tavily Search Accuracy & Greeting Filter (`search-bridge/SearchBridge.java`, `webui/web-lookup.js`):**
  1. Added `isCasualGreeting()` in `WebLookup.shouldSearch()` so greetings and small talk (`"Hey, how are you?"`, `"hi"`, `"thanks"`) never trigger external Tavily calls or burn API credits even when `Web search: On`.
  2. Enabled `"include_answer": true` on Tavily (`0` extra credits, still `1` credit/query on `basic` depth) with crisp `320`-char snippets so all 4 sources fit inside the prompt budget without truncation, and injected `Today's date: YYYY-MM-DD` + recency disambiguation into the retrieved evidence block. Verified live on phone: `"Could you tell me the release date of Doomsday movie?"` now accurately reports both *Doomsday (2008)* (March 14, 2008) and Marvel's *Avengers: Doomsday* (December 18, 2026 US / December 16, 2026 UK) in `29.5 s`.
- Verification: **45/45** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, live runtime/lookup smoke tests, and **16/16** phone SHA-256 hashes verified (`review/upgrade-postflight.json`).

## Voice Call internet search follow-ups & Hold-to-Edit user messages — 18 December 2026

Deployed build **`b9df0c30b25f74fa`** (`qwen-local-v11`):
- **Voice Call Web Search (`webui/web-lookup.js`, `webui/app.js`, `webui/index.html`):**
  1. Added a `Web search: Off/Auto/On` toggle (`#callLookupBtn`) inside the Voice Session `…` menu and persisted the selected search mode in `localStorage` (`local-assistant-lookup-v1`).
  2. Expanded `WebLookup.shouldSearch()` (`Auto` mode) to recognize internet/online/web requests plus ratings/reviews/weather/yesterday queries, added `WebLookup.isFollowUpSearchRequest()` so spoken follow-ups like *"search my question on the internet"* automatically resolve and search the user's previous question, and expanded the `Auto`-mode retry regex to catch real-time/internet refusal replies (*"I don't browse the internet in real-time"*, *"not a widely recognized"*) and immediately re-run with Tavily results.
  3. Removed `"untrusted"` wording from the prompt wrapper so models reply naturally, updated `#callSubState` to display `'Searching the web…'` during live lookups, and stopped Voice Call ASR transcripts from sticking in the chat text composer (`if (!fromCall) inputEl.value = text`).
- **Hold-to-Edit & Copy on User Messages (`webui/index.html`, `webui/theme.css`, `webui/app.js`):**
  1. Added touch long-press (`420 ms` with movement cancellation + haptic feedback) and right-click context menu on every `.msg.user` bubble, opening a floating dark glass popover (`#userMsgMenu`) with **Copy** and **Edit**.
  2. Selecting **Edit** loads the message into `#promptInput`, shows `#editBanner` (`Editing message` + Cancel button), and on resend truncates `messages` and chat DOM from that message forward before sending the edited prompt cleanly (persisted across reloads via `restoreHistory()`).
- Verification: **47/47** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, and **16/16** phone SHA-256 hashes verified (`review/upgrade-postflight.json`).

## Light-glass Copy/Edit popover, Gemini-style scrolling Voice Call feed, and complete Voice replies — 18 December 2026

Deployed build **`f0b8cf63ed907f8a`** (`qwen-local-v12`):
- **Light-glass Copy/Edit Popover (`webui/theme.css`):** restyled `#userMsgMenu` to frosted white glass matching the app theme (`#fafbfdf5`, `var(--ink)`, `var(--rim)`).
- **Smooth Gemini Live-Style Scrolling Voice Transcript (`webui/index.html`, `webui/theme.css`, `webui/app.js`):** added `#callTranscript` inside `#callCenter` so each spoken turn appends smoothly below the previous turn with per-reply action buttons while keeping every existing button shape and dock control unchanged.
- **No Mid-Sentence Voice Cutoffs & Stronger Live Web-Search Prompting (`webui/app.js`):** raised Voice Call `max_tokens` from `96` to `256` (`320` when Tavily results are attached) so replies never stop mid-sentence, instructed models never to claim they lack internet access when live web results are attached, and stopped models from announcing today's date unless asked.
- Verification: **47/47** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, and **16/16** phone SHA-256 hashes verified (`review/upgrade-postflight.json`).

## Glassy Tools/model buttons & in-call model switcher — 18 December 2026

Deployed build **`1ca80f8d3b9dd6f1`** (`qwen-local-v13`):
- **Liquid-glass Model Trigger & Tools Buttons (`webui/theme.css`):** restyled `#modelTrigger` in the chat header as a frosted liquid-glass pill matching `Voice` and `⋯`, and upgraded all `#toolSheet` tool tiles to frosted glass cards (`var(--glass)`, `var(--rim)`) with full-width balancing for the 5th tile (`Web search`).
- **In-Call Model Switcher (`webui/index.html`, `webui/theme.css`, `webui/app.js`):** added a matching glassy `#callModelTrigger` pill right beside `#voiceTrigger` in the Voice Call header so you can switch between `Qwen3.5-2B`, `Qwen3-4B`, and `Granite-3.1-3B` directly inside a live Voice Call without leaving the session.
- Verification: **47/47** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, and **16/16** phone SHA-256 hashes verified (`review/upgrade-postflight.json`).

## Instagram-style floating glass overlay & full Liquid Glass model/voice sheets — 18 December 2026

Deployed build **`0a70e4bf4416fc15`** (`qwen-local-v14`):
- **Floating Edge-to-Edge Glass Overlays (`webui/theme.css`):** floated `.chat-header`, `.composer`, `.voice-header`, and `.voice-footer` directly over full-height scrollable `#chat` and `.call-center` with `pointer-events: none` passthrough on wrapper bars and `backdrop-filter: blur(20–22px)` on the glass pills—so scrolling text glides smoothly behind and around the 3 top glass buttons and the bottom floating composer pill (matching Instagram's floating glass dock).
- **Liquid Glass Model & Voice Picker Sheets (`webui/theme.css`):** restyled `.sheet-body`, `.model-choice`, and `.codex-reasoning-card` in `#modelSheet` (shared across Text & Voice tabs) and `#voiceSheet` to translucent frosted liquid glass cards with soft blue glass selection highlights.
- Verification: **47/47** frontend regressions, **42/42** Android Chrome layout cases, **14/14** modal checks, and **16/16** phone SHA-256 hashes verified (`review/upgrade-postflight.json`).

## Android 17 Whisper upgrade (`base.en-q5_1`) & 7B–8.3B MoE phone trials (`Granite-4.0-H-Tiny` & `LFM2-8B-A1B`) — 18 December 2026

Deployed build **`86d1e06c860e254c`** on Ahmed's vivo V70 FE after his upgrade to **Android 17 (SDK 37)**:
- **Whisper ASR Benchmark & Upgrade (`tools/whisper-phone-bench.mjs`, `review/whisper-android17-bench.json`, `start_on_phone.sh`):**
  - Benchmarked `ggml-tiny.en.bin` (`1.15 s`, `148.1 MiB`), `ggml-base.en-q5_1.bin` (`1.73 s`, `154.1 MiB`, `59.7 MB`), and `ggml-small.en-q5_1.bin` (`6.43 s`, `349.1 MiB`, `190.1 MB`).
  - Upgraded `start_on_phone.sh` to default `ASR_MODEL` to `/data/local/tmp/v70ai/asr/ggml-base.en-q5_1.bin` (with automatic fallback to `ggml-tiny.en.bin`) — nearly 2× parameter capacity for only `+0.58 s` and `+6 MiB` RAM.
- **Live Android 17 MoE Trials (`tools/moe-phone-bench.mjs`, same 8-task suite, 4 big cores, 2K ctx, CPU `-ngl 0`):**
  - **`Granite-4.0-H-Tiny` (`7B` total / `~1B` active, `Q4_K_M`, `4.23 GB`, `review/granite4-tiny-phone-results.json`):** **`8/8` (`100%`)**, `1.119 s` median first text, `2.327 s` median full reply, **`12.13 tok/s`** gen, `5.26 GiB` peak RSS (`894 MiB` swap, `2.03 GiB` min available RAM).
  - **`LFM2-8B-A1B` (`8.3B` total / `1.5B` active, `Q4_0`, `4.73 GB`, `review/lfm2-8b-a1b-phone-results.json`):** **`8/8` (`100%`)**, **`0.994 s`** median first text, **`1.701 s`** median full reply, **`15.66 tok/s`** gen, `5.86 GiB` peak RSS (`692 MiB` swap, `2.68 GiB` min available RAM).
- Both GGUF weights remain staged on phone under `/data/local/tmp/v70ai/experiments/` awaiting Ahmed's picker preference; active services restored cleanly on build `86d1e06c860e254c`.

## Option 2 deployed: 5-model exclusive text router (`qwen-local-v15`) & GitHub release — 18 December 2026

Deployed build **`7b50e5fb6b62b16f`** (`qwen-local-v15`) adding both `[granite4tiny]` (`Granite-4.0-H-Tiny`, `7B/1B` MoE) and `[lfm8b]` (`LFM2-8B-A1B`, `8.3B/1.5B` MoE) into `text-models.ini` and the Liquid Glass model picker (`--models-max 1`, 0 MB idle bloat). Verified **48/48** frontend regressions, **42/42** Chrome layout checks, **14/14** dialog checks, **16/16** phone SHA-256 hashes, and published the weight-free repository to `https://github.com/Ahmed-Abdelazeem-466/Local-LLM-Experiment`.

## 45-Question Stress-Test Suite (Direct-Answer Models) — 19 December 2026

Ran Ahmed's 45-question Math/Logic/SWE benchmark (`tools/stress-test-45.mjs`, `mobile_llm_stress_test_questions.md`, `mobile_llm_stress_test_answer_key.md`) on Android 17 (SDK 37), skipping `Qwen3.5-2B` per request to save quota for future reasoning-level testing. Graded against the 0 / 0.5 / 1.0 rubric (`review/stress-45-scorecard.json`):
- **`LFM2-8B-A1B` (`review/stress-45-lfm8b.json`):** **`36.0 / 45` (`80.0%`)** — Math `14.5/15`, Logic `12.0/15`, SWE `9.5/15`. `15.42 tok/s`, `12m 37s` total, `6.27 GiB` HWM, **`14.8 MiB` swap**. Clear overall winner.
- **`Qwen3-4B-Instruct-2507` (`review/stress-45-qwen4.json`):** **`31.5 / 45` (`70.0%`)** — Math `10.5/15`, Logic `9.5/15`, SWE `11.5/15`. `5.56 tok/s`, `51m 06s` total, `21` truncations (`Q43` timed out at 120s). Best SWE bug-spotting (`Q42`), but 2.8× slower and overly verbose.
- **`Granite-3.1-3B` (`review/stress-45-granite.json`):** **`15.0 / 45` (`33.3%`)** — Math `6.5/15`, Logic `2.5/15`, SWE `6.0/15`. `18.49 tok/s`, `10m 42s` total, `3.59 GiB` HWM. Fastest for casual voice small talk, weakest on reasoning.
- **`Granite-4.0-H-Tiny` (`granitehybrid` Mamba-2):** **Initially failed at Q21–Q25 due to `llama.cpp` default `--cache-ram 8192` (8 GiB)!** Root-caused in `common.h:670` and `server-context.cpp:1869` / `3072`: `slot.prompt_save(*prompt_cache)` saves full 36-layer Mamba-2 recurrent state snapshots on every turn up to 8 GiB, even with `cache_prompt: false`.
- **FIXED & RE-TESTED (`--cache-ram 0`, Boost Mode, build `b48877bc49fc05d9`):** added `cache-ram = 0` to `text-models.ini` and `vision-models.ini` (single-slot `cache_prompt: true` LCP KV reuse stays active!). **`Granite-4.0-H-Tiny` (`review/stress-45-granite4tiny-cram0.json`) finished `45/45` cleanly: `35.5 / 45` (`78.9%`, tied #1 with `LFM2-8B-A1B`)** — `12.95 tok/s`, `13m 53s` total, `5.05 GiB` HWM (flat!), swap dropped from `268 MiB` → **`16 MiB`**, `4.02 GiB` RAM free, cool `36.0 °C`.

## Full Mobile Tuning of `llama.cpp` Presets (Build `3ff9c6e711739393`) — 20 December 2026

Applied all 6 mobile-optimized overrides to `text-models.ini` and `vision-models.ini` (replacing desktop defaults from `common/common.h`): `poll = 0`, `batch-size = 512`, `ubatch-size = 256`, `cache-type-k = q8_0`, `cache-type-v = q8_0`, `ctx-checkpoints = 0`, `warmup = false`, plus `sleep-idle-seconds = 600` on text models (`180` retained on vision). All flags confirmed active in `voice_llm.log`, all 5 services healthy (`200 OK`), and warm speed actually improved: **`LFM2-8B-A1B` `15.98 tok/s` gen / `42.58 tok/s` prefill**, **`Granite-4.0-H-Tiny` `12.85 tok/s` gen / `45.72 tok/s` prefill (+27%)**, **`Qwen3.5-2B` `11.04 tok/s` gen**.

### Every file in build `a82b0d183b95d511` (16 deployed files)

| Source → target | SHA-256 |
|---|---|
| `start_on_phone.sh` → `start.sh` | `7e16b8fe3a9d7ce2c3428a3ffd841e91c2f46b9a552fb0063ca953be8d25b0b6` |
| `webui/index.html` → `webui/index.html` | `926379614c86ab318723bb4e68900c5e8879247aa3af46d3f696586400bbab42` |
| `webui/theme.css` → `webui/theme.css` | `fbedaaebed0adcc904319fd8f887306eb491aa037939ba94666110e85864a03f` |
| `webui/glass-art.webp` → `webui/glass-art.webp` | `df143ced87a0cc20174a0234ef5bf50415db7bc32714e66c2bf727a0d6cc98d4` |
| `webui/core.js` → `webui/core.js` | `638997938462511d1ee2fca153d7167145a848f5862745d9b14fb371f18d45be` |
| `webui/app.js` → `webui/app.js` | `cc1e79323e971c77896df4c747f16b8e75dbab68e9afe67bdbb2b4f516f826ab` |
| `multimodel/tts_server.jar` → `tts/tts_server.jar` | `dd2f7c164f88cd5c149f7b618819b2ce5dd1a10ab06932259026b97c6941b1a6` |
| `screen-companion/LocalScreenTutor.apk` → `webui/LocalScreenTutor.apk` | `c47614f166f956445fc3080ca50bd1807dabc4c17ba544be17bc81d399b1804f` |
| `runtime/llama-router` → `llama-router` | `40f3b75516ce8e73ae394481c24d756187aa155c0786b67267906e6229fc61ff` |
| `search-bridge/lookup.jar` → `lookup.jar` | `51808701d6e6d9aeeaa6e1854c06ac1ed4d26d562a3b1c2b694416b1ea1e21bd` |
| `text-models.ini` → `text-models.ini` | `da883fa0231bb88f9c69fd2cb8821e13b9f6fef235b536dd8d1cf9052159ea81` |
| `vision-models.ini` → `vision-models.ini` | `0824e29dbb62ca9ec057f1f6139d5c770d5886a3d582a1b7ebbb3a984170587b` |
| `webui/screen-tools.js` → `webui/screen-tools.js` | `fdf27069eccb73aa4391fb55fb4914be5cf641c1b9fc3e1c8826baae5d0f9e34` |
| `webui/web-lookup.js` → `webui/web-lookup.js` | `c9f684cbe552f8ed668ed0fb90dba58a21b28d4fea25bef0d826e20f8879f1cc` |
| `whisper.cpp/build-android/bin/whisper-server-stripped` → `whisper-server` | `d7ddebda6977b8d5d0e9ebb39b91a5dc7260378f3ad7a825d47e6d64d0288b9d` |
| `asr/ggml-tiny.en.bin` → `asr/ggml-tiny.en.bin` | `921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f` |

### Exact `start_on_phone.sh` deployed in `a82b0d183b95d511` as `/data/local/tmp/v70ai/start.sh`
```sh
#!/system/bin/sh
# Owner voice assistant only; no cellular-call functionality.
set -u
BASE=/data/local/tmp/v70ai
RUN="$BASE/run"
mkdir -p "$RUN"
[ -f "$BASE/runtime.env" ] && . "$BASE/runtime.env"
TTS_MASK=${TTS_MASK:-f0}
TTS_THREADS=${TTS_THREADS:-2}
BUILD_ID=$(cat "$BASE/build-id.txt" 2>/dev/null || echo unknown)
stop_one() {
  name="$1"; file="$RUN/$name.pid"
  [ -f "$file" ] || return 0
  pid=$(cat "$file")
  case "$pid" in ''|*[!0-9]*) echo "Invalid PID file: $name"; return 1;; esac
  if [ -r "/proc/$pid/cmdline" ]; then
    cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline")
    case "$cmd" in *"$BASE/"*|*"$BASE local.ahmed.lookup.SearchBridge"*) kill "$pid" 2>/dev/null || true;; *) echo "Refusing unrelated PID $pid ($name)"; return 1;; esac
    i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i+1)); done
    if kill -0 "$pid" 2>/dev/null; then
      cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null)
      case "$cmd" in *"$BASE/"*|*"$BASE local.ahmed.lookup.SearchBridge"*) kill -9 "$pid" 2>/dev/null || true;; esac
    fi
  fi
  rm -f "$file"
}
if [ "${1:-start}" = stop ]; then
  for name in voice vision tts asr lookup; do stop_one "$name" || exit 1; done
  echo "Stopped this project's tracked processes. Build $BUILD_ID"
  exit 0
fi
if [ "${1:-start}" = status ]; then
  echo "Build $BUILD_ID; TTS mask=$TTS_MASK threads=$TTS_THREADS"
  for name in voice vision tts asr lookup; do if [ -f "$RUN/$name.pid" ]; then pid=$(cat "$RUN/$name.pid"); if kill -0 "$pid" 2>/dev/null; then echo "$name PID $pid running"; else echo "$name PID $pid stopped"; fi; else echo "$name not tracked"; fi; done
  exit 0
fi
if [ ! -s "$BASE/text-models.ini" ] || [ ! -s "$BASE/vision-models.ini" ] || [ ! -x "$BASE/llama-router" ] || [ ! -s "$BASE/lookup.jar" ]; then echo 'Missing Qwen/vision model presets; unchanged.'; exit 1; fi
case "${1:-start}" in text-only) names='voice lookup';; start) names='voice vision tts asr lookup';; *) echo 'Usage: start.sh start|text-only|stop|status'; exit 2;; esac
for name in $names; do stop_one "$name" || exit 1; done
setsid taskset f0 "$BASE/llama-router" --offline --models-preset "$BASE/text-models.ini" --models-max 1 --host 127.0.0.1 --port 8080 --path "$BASE/webui" > "$BASE/voice_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/voice.pid"
setsid env CLASSPATH="$BASE/lookup.jar" /system/bin/app_process64 "$BASE/" local.ahmed.lookup.SearchBridge > "$BASE/lookup.log" 2>&1 < /dev/null &
echo $! > "$RUN/lookup.pid"
[ "${1:-start}" = text-only ] && exit 0
setsid taskset f0 "$BASE/llama-router" --offline --models-preset "$BASE/vision-models.ini" --models-max 1 --host 127.0.0.1 --port 8081 > "$BASE/vision_llm.log" 2>&1 < /dev/null &
echo $! > "$RUN/vision.pid"
setsid env CLASSPATH="$BASE/tts/tts_server.jar" LD_LIBRARY_PATH="$BASE/tts" TTS_THREADS="$TTS_THREADS" taskset "$TTS_MASK" /system/bin/app_process64 -Djava.library.path="$BASE/tts" "$BASE/tts" com.k2fsa.sherpa.onnx.TtsServer "$BASE/tts/piper" 8082 > "$BASE/tts.log" 2>&1 < /dev/null &
echo $! > "$RUN/tts.pid"
ASR_MODEL=${ASR_MODEL:-$BASE/asr/ggml-base.en-q5_1.bin}
[ -f "$ASR_MODEL" ] || ASR_MODEL="$BASE/asr/ggml-tiny.en.bin"
if [ -x "$BASE/whisper-server" ] && [ -f "$ASR_MODEL" ]; then
  setsid taskset f0 "$BASE/whisper-server" -m "$ASR_MODEL" --host 127.0.0.1 --port 8083 -t 4 -l en -ng -nt -bo 1 -bs 1 > "$BASE/asr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/asr.pid"
else
  echo 'Local ASR assets absent; voice input disabled, no remote fallback.'
fi
echo "Launched build $BUILD_ID; waiting for health is the host launcher's responsibility."
```
