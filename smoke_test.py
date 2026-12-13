import base64
import json
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

def ask(msgs):
    req = urllib.request.Request(
        "http://127.0.0.1:18080/v1/chat/completions",
        data=json.dumps({"messages": msgs, "max_tokens": 55, "temperature": 0.3}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=90) as r:
        res = json.loads(r.read().decode("utf-8"))
        txt = res["choices"][0]["message"]["content"]
        t = res.get("timings", {})
        print("REPLY:", txt)
        print(f"TIMINGS: prefill={t.get('prompt_per_second', 0):.1f} tok/s | decode={t.get('predicted_per_second', 0):.2f} tok/s")

print("=== TEST 1: ARABIC + ENGLISH ===")
ask([{"role": "user", "content": "قل مرحباً بجملة عربية قصيرة ثم اشرح في سطر واحد معنى On-Device AI."}])

print("=== TEST 2: VISION IMAGE ===")
with open(r"d:\Local LLM\Screenshot_20261209_181613.jpg", "rb") as f:
    b64 = base64.b64encode(f.read()).decode("ascii")
ask([{"role": "user", "content": [
    {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
    {"type": "text", "text": "What app name and star rating are shown in this screenshot? Answer in one short sentence."},
]}])
