import base64, io, json, time, urllib.request
from PIL import Image

im = Image.open(r"d:\Local LLM\Screenshot_20261209_181613.jpg")
im.thumbnail((252, 252))
buf = io.BytesIO()
im.save(buf, format="JPEG", quality=82)
b64 = base64.b64encode(buf.getvalue()).decode("ascii")

t0 = time.time()
req = urllib.request.Request(
    "http://127.0.0.1:18080/v1/chat/completions",
    data=json.dumps({
        "messages": [{"role": "user", "content": [
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
            {"type": "text", "text": "What app is shown here in 6 words?"},
        ]}],
        "max_tokens": 25,
    }).encode("utf-8"),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=60) as r:
    res = json.loads(r.read().decode("utf-8"))
    dt = time.time() - t0
    pms = res.get("timings", {}).get("prompt_ms", 0) / 1000.0
    print("Reply:", res["choices"][0]["message"]["content"])
    print(f"Vision prefill: {pms:.1f}s | Total with reply: {dt:.1f}s")
