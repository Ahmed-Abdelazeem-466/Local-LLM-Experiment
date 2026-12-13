import base64
import io
import json
import time
import urllib.parse
import urllib.request
from PIL import Image

print("Waiting for all 3 offline specialists (:8080 Voice, :8081 Vision, :8082 Neural TTS)...")
for name, port in [("LFM2-1.2B Voice", 18080), ("SmolVLM2-500M Vision", 18081), ("Piper Neural TTS", 18082)]:
    for i in range(30):
        try:
            r = urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2)
            if r.status == 200:
                print(f"  [OK] {name} -> {r.read().decode()}")
                break
        except Exception:
            pass
        time.sleep(1)

# 1. Pre-warm & benchmark LFM2-1.2B Voice Call latency
sys_prompt = (
    "You are Ahmed's friendly, sharp offline voice assistant running on his vivo phone. "
    "Reply naturally in 1 to 2 concise spoken English sentences with no markdown, no bullet points, and no emojis."
)
for turn_label, prompt in [("Cold Cache Warmup", "Hey, are you ready?"), ("Cached Live Call Turn", "Tell me a fun one-sentence fact about space!")]:
    t0 = time.time()
    req = urllib.request.Request(
        "http://127.0.0.1:18080/v1/chat/completions",
        data=json.dumps({
            "messages": [{"role": "system", "content": sys_prompt}, {"role": "user", "content": prompt}],
            "cache_prompt": True,
            "max_tokens": 60,
            "temperature": 0.6,
        }).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.loads(r.read().decode("utf-8"))
        dt = time.time() - t0
        reply = res["choices"][0]["message"]["content"]
        tm = res.get("timings", {})
        print(f"\n[{turn_label}] LFM2-1.2B:")
        print(f"  Reply : {reply}")
        print(f"  Speed : prefill={tm.get('prompt_ms',0):.0f}ms | decode={tm.get('predicted_per_second',0):.1f} tok/s | total={dt:.2f}s")

# 2. Benchmark Piper Neural TTS synthesis speed
t0 = time.time()
tts_q = urllib.parse.quote("Hey Ahmed! Your new multi-model voice assistant is fast and completely offline.")
with urllib.request.urlopen(f"http://127.0.0.1:18082/tts?text={tts_q}", timeout=15) as r:
    wav_bytes = r.read()
    dt = time.time() - t0
    assert wav_bytes[:4] == b"RIFF", "Invalid WAV header!"
    duration_sec = (len(wav_bytes) - 44) / (22050 * 2)
    print(f"\n[Piper Neural TTS] Synthesized {duration_sec:.2f}s of 22kHz WAV audio in {dt*1000:.0f} ms ({duration_sec/max(dt,0.001):.1f}x real-time!)")

# 3. Benchmark SmolVLM2-500M Live Camera 320px frame scan speed
im = Image.open(r"d:\Local LLM\Screenshot_20261209_181613.jpg")
im.thumbnail((320, 320))
buf = io.BytesIO()
im.save(buf, format="JPEG", quality=83)
b64 = base64.b64encode(buf.getvalue()).decode("ascii")

t0 = time.time()
req = urllib.request.Request(
    "http://127.0.0.1:18081/v1/chat/completions",
    data=json.dumps({
        "messages": [{"role": "user", "content": [
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
            {"type": "text", "text": "What app name is shown in this image? Answer in one short sentence."},
        ]}],
        "max_tokens": 40,
        "temperature": 0.3,
    }).encode("utf-8"),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=45) as r:
    res = json.loads(r.read().decode("utf-8"))
    dt = time.time() - t0
    reply = res["choices"][0]["message"]["content"]
    tm = res.get("timings", {})
    print(f"\n[SmolVLM2-500M Camera Eye]:")
    print(f"  Reply : {reply}")
    print(f"  Speed : vision_prefill={tm.get('prompt_ms',0)/1000:.2f}s | decode={tm.get('predicted_per_second',0):.1f} tok/s | total={dt:.2f}s")
