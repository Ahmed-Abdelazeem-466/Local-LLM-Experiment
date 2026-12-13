#!/system/bin/sh
pkill -x llama-server 2>/dev/null
pkill -f "[T]tsServer" 2>/dev/null
sleep 1

# 1. Instant Voice & Chat Brain: LFM2-1.2B on :8080 (also serves WebUI)
setsid taskset f0 /data/local/tmp/v70ai/llama-server \
  -m /data/local/tmp/v70ai/models/lfm2-1.2b.gguf \
  --host 127.0.0.1 \
  --port 8080 \
  --path /data/local/tmp/v70ai/webui \
  -np 1 \
  -t 4 -tb 4 \
  --cpu-range 4-7 --cpu-strict 1 \
  --cpu-range-batch 4-7 --cpu-strict-batch 1 \
  -c 2048 \
  --flash-attn on \
  --temp 0.6 \
  --top-p 0.9 \
  --repeat-penalty 1.1 \
  > /data/local/tmp/v70ai/voice_llm.log 2>&1 < /dev/null &

# 2. Fast Live Camera & Photo Eye: SmolVLM2-500M-Video on :8081
setsid taskset f0 /data/local/tmp/v70ai/llama-server \
  -m /data/local/tmp/v70ai/models/smolvlm2-500m.gguf \
  --mmproj /data/local/tmp/v70ai/models/mmproj-smolvlm2-500m.gguf \
  --host 127.0.0.1 \
  --port 8081 \
  -np 1 \
  -t 4 -tb 4 \
  --cpu-range 4-7 --cpu-strict 1 \
  --cpu-range-batch 4-7 --cpu-strict-batch 1 \
  -c 2048 \
  --flash-attn on \
  --image-min-tokens 64 \
  --image-max-tokens 64 \
  --temp 0.4 \
  > /data/local/tmp/v70ai/vision_llm.log 2>&1 < /dev/null &

# 3. Studio Human Voice: Piper VITS Offline Neural TTS on :8082
setsid env CLASSPATH=/data/local/tmp/v70ai/tts/tts_server.jar \
  LD_LIBRARY_PATH=/data/local/tmp/v70ai/tts \
  taskset f0 /system/bin/app_process64 \
  -Djava.library.path=/data/local/tmp/v70ai/tts \
  /data/local/tmp/v70ai/tts \
  com.k2fsa.sherpa.onnx.TtsServer \
  /data/local/tmp/v70ai/tts/piper 8082 \
  > /data/local/tmp/v70ai/tts.log 2>&1 < /dev/null &

sleep 2
echo "Active PIDs:"
ps -A -o PID,NAME,ARGS | grep -E "llama-server|TtsServer" | grep -v grep
