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
if [ -x "$BASE/whisper-server" ] && [ -f "$BASE/asr/ggml-tiny.en.bin" ]; then
  setsid taskset f0 "$BASE/whisper-server" -m "$BASE/asr/ggml-tiny.en.bin" --host 127.0.0.1 --port 8083 -t 4 -l en -ng -nt -bo 1 -bs 1 > "$BASE/asr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/asr.pid"
else
  echo 'Local ASR assets absent; voice input disabled, no remote fallback.'
fi
echo "Launched build $BUILD_ID; waiting for health is the host launcher's responsibility."
