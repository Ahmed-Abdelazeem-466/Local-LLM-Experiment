# Phone assistant repairs — 13 December 2026

The repaired prototype is deployed in the original `D:\Local LLM` project, and all four phone services are healthy. The frontend passes **20/20 regression tests**, Piper passes **4/4 backend tests**, and the downloaders pass **7/7 tests**. The requested **20 live English microphone turns with human-heard timestamps are still pending**. The real-browser ASR check below used prerecorded speech, not a live microphone.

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

No replacement text/vision LLM was downloaded or deployed. No APK work was started. Cellular-call answering is out of scope; the visible UI now says **Voice Session**. Some internal `Call` function names remain for compatibility, but they control only the owner's browser voice session.

## Files changed and why

| Files | Changes and tests | Result / remaining limits |
|---|---|---|
| `webui/index.html` | Remove old inline engine, use separate scripts, expose selected-image/text controls, local-ASR status, transcript/timing exports, human-heard marker, and honest labels. | Actual phone Chrome loads the page and both scripts without JavaScript exceptions. |
| `webui/app.js` | Per-turn controller/ownership; cancel-and-replace; exactly-once playback settlement; bounded serial POST TTS; checked HTTP/content types; timed health checks; explicit image selection/follow-ups; local transcript save/delete/export. | Original four reproduced defects now pass regression tests. Camera preview alone stays on the text model. |
| `webui/app.js` — speech | Local WebAudio PCM capture; RMS speech activity threshold; 700 ms silence endpoint; 20 s capture cap; 16 kHz WAV; local Whisper multipart POST; visible ASR failures; Stop rejects stale transcripts. No browser recognition or system-TTS fallback. | Real Chrome ASR fixture and Piper playback pass with both radios OFF. Permission handling and 20 live utterances still need the human test. RMS endpointing is a simple VAD estimate, not a learned noise-robust detector. |
| `webui/app.js` — evidence | Persist/export timing records; keep playback onset separate from a first-valid human heard tap. | Tests verify tap eligibility/once-only recording and local timing save/restore. Human tap includes reaction time. |
| `webui/core.js` | Shared SSE/UTF-8 parser, pair-preserving conservative character/token context budget, sentence chunker with length/time fallback and split-decimal handling, resampler/WAV encoder. | **20/20** total frontend regressions in `review/frontend-regression-results.json`. Context cost is an estimate, not an embedded tokenizer. |
| `multimodel/TtsServer.java` | Bounded request line/headers/body/text; POST UTF-8 text/plain plus GET compatibility; single bounded synthesis executor; bounded connections; responsive health; 429 overload; loopback CORS origins including ports; `TTS_THREADS`; mock mode. | **4/4** host integration tests. Native Android jar built and actual Chrome POST/playback passed. A synthesis already executing inside JNI cannot be preempted; Stop cancels client work/output, not native compute already underway. |
| `tools/build-tts.ps1` | Compile release11 classes, package classes jar for d8, use Android35 library, verify candidate dex jar before replacing deployment artifact. | Final Android jar **20,892 bytes**, with `classes.dex`. Existing JDK/SDK only. |
| `tools/download_asset.py`; `models/download_models.py`; `models/fast_dl.py`; `multimodel/download_multimodel.py` | Relative/configurable paths, `.part`, validated range responses, hash required, atomic completion, guarded entry points. Fix EOF for responses without Content-Length. | **7/7** localhost fixtures: missing pin, complete-file verification, ignored Range, interrupted resume, wrong range, hash mismatch, lengthless response. No LLM download was run. |
| `tools/phone.ps1`; `start_phone_ai.bat`; `stop_phone_ai.bat`; `start_on_phone.sh`; `.gitattributes` | Separate deploy/start; seven-file allowlist; staged SHA-256 verification; old phone copies; content build ID; startup health deadline; dynamically selected single device; ADB port5038; tracked project PIDs; no broad process kills; configurable TTS mask; LF shell files. | Actual repeated deployments/restarts and four-service health gate pass. Startup correctly failed before the unsupported Whisper argument was removed. Final native Piper thread check: all **20 observed threads allowed CPUs4–7**. |
| `tools/build-asr.ps1`; `tools/fetch-asr.mjs`; `review/asr-asset.json` | Pinned whisper.cpp source; authoritative model hash verification; ARM64 static CPU build; use existing SDK; Node fetcher replaces broken isolated-Python fetch path. | Native ASR build and actual phone inference pass. Source commit `c331e9ca30b539cb5104150cabd654b6d6cd011c`; tiny.en size77,704,715 bytes. |
| `tools/try-vulkan.ps1` | Separate candidate build directory; preserve working CPU binary; intended encoder-only comparison with LLM layers on CPU. | Configure blocked by missing SPIRV-Headers package. No GPU phone benchmark or speedup claim. |
| `verify_multimodel.py`; `tools/phone-audit.mjs`; `tools/phone-browser.mjs` | Replace hard-coded forwards/paths and non-streamed latency labels. Own temporary forwards; fail health checks; record network state; measure SSE stages; controlled affinity A/B; separate fresh/cache vision; actual Chrome smoke/fixture checks. | Raw actual-device results under `review`. Browser `live --offline` mode is a bounded, human-operated 20-turn collector, prepared but not yet run. Its ten-minute deadline restores initial network settings. |
| `review/frontend-regression.mjs`; `review/tts-server-tests.py`; `review/tooling-tests.py` | Positive regressions, backend/mock HTTP checks, downloader fixture server. | **20 + 4 + 7 pass**. These counts are software tests, **not 20 live voice turns**. |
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

## Live voice acceptance — still pending

Prepared command:

```powershell
& 'D:\Program Files\nodejs\node.exe' .\tools\phone-browser.mjs live --offline
```

It opens the owner voice session, records only newly created microphone turns, displays a0/20 counter, samples phone network settings, and saves progress to `review/phone/browser-live-progress.json`. A complete turn requires ASR, first text, first sentence, software playback, and a **human “Mark: I heard audio” tap**. It stops after20 such turns or ten minutes and restores the initial network state. It does not start microphone capture until the user taps the orb. Permission prompts must be answered on the phone.

For each turn: tap the orb, speak a short English question, stop speaking (or tap again), then tap **Mark: I heard audio** as soon as the speaker starts. Wait for the answer to finish before the next question. Use varied questions and note wrong answers. The baseline is the last RMS-detected speech sample; the heard marker includes human reaction time. Exact acoustic onset would require an independent recording setup.

**The definition of done is not met until this live test is performed and its results reviewed.** There are currently zero measured human-heard turns. No synthetic fixture is counted toward the required20.

**User decision, 19:26 on 13 December 2026:** “Not now—save current results.” The live collector was not started. Current code, deployment manifest, regression proof, and existing phone measurements are preserved; no additional phone test or network change was made after this decision.

## Deployment and integrity

Final deployed build: **`f65d6c18ea16e3ea`**, deployed18:45. All four `/health` endpoints returned HTTP200 after startup and again at18:48. Services bind to phone loopback only: text/UI8080, vision8081, Piper8082, Whisper8083.

| Local source | Phone target under `/data/local/tmp/v70ai/` |
|---|---|
| `start_on_phone.sh` | `start.sh` |
| `webui/index.html` | `webui/index.html` |
| `webui/core.js` | `webui/core.js` |
| `webui/app.js` | `webui/app.js` |
| `multimodel/tts_server.jar` | `tts/tts_server.jar` |
| `whisper.cpp/build-android/bin/whisper-server-stripped` | `whisper-server` |
| `asr/ggml-tiny.en.bin` | `asr/ggml-tiny.en.bin` |

Every file was SHA-256 verified on the phone before replacement. All hashes and source paths are in `review/deployment.json`. Final launcher/app/jar hashes were read back again at18:48. Existing `llama-server`, text/vision weights, projector, JNI libraries, and Piper voice assets were untouched. The build ID is generated metadata in `build-id.txt`; tracked runtime PID files and logs are generated by startup. A temporary accessibility dump `ui-audit.xml` was created for local inspection, not used as application code.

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

1. Run and review the20 live English voice turns; report ASR, first text, first sentence, and human-heard latency distributions and failures with the recorded network states.
2. Vulkan encoder-only performance was **not measured**. Configure failed on missing `SPIRV-HeadersConfig.cmake`; source additionally requires a native host C/C++ compiler for shader generation, and none was found in the initial toolchain inspection. CPU inference remains intact. No global toolchain/driver install was attempted.
3. English on-device OCR → text-model routing remains a next app-stage feature. It was not implemented by silently adding another model/runtime in this ASR-only build session. Fresh-image CPU latency remains about28 seconds.
4. Transcripts/timing records are browser-local storage, not encrypted durable notes or retrieval memory. There is no secretary action/tool system. Context budgeting is conservative and approximate; visual follow-ups retain the image but are not full multimodal dialogue memory.
5. No long-duration thermal, battery, noisy-microphone, echo, or Arabic acceptance suite has been run. Short English replies remain the intended scope. Local-only processing is implemented; model accuracy still needs task-specific acceptance.
6. Prototype loopback endpoints are not authenticated production APIs. The broader API-key/security redesign was deferred as requested. The final app should use in-app model calls rather than exposing these HTTP prototype services.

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
if [ -x "$BASE/whisper-server" ] && [ -f "$BASE/asr/ggml-tiny.en.bin" ]; then
  setsid taskset f0 "$BASE/whisper-server" -m "$BASE/asr/ggml-tiny.en.bin" --host 127.0.0.1 --port 8083 -t 4 -l en -ng -nt -bo 1 -bs 1 > "$BASE/asr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/asr.pid"
else
  echo 'Local ASR assets absent; voice input disabled, no remote fallback.'
fi
echo "Launched build $BUILD_ID; waiting for health is the host launcher's responsibility."
```

## Implementation source pins

Whisper source: https://github.com/ggml-org/whisper.cpp/commit/c331e9ca30b539cb5104150cabd654b6d6cd011c . Model repository revision: `5359861c739e955e79d9a303bcbc70fb988958b1` in `ggerganov/whisper.cpp`. The authoritative model SHA-256 is `921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f`, retained in `review/asr-asset.json` and verified before phone deployment. Server API documentation: https://github.com/ggml-org/whisper.cpp/tree/master/examples/server .
