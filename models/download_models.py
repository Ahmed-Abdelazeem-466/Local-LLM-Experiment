import os, sys, time, urllib.request

files = [
    ("https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf",
     r"d:\Local LLM\models\mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf"),
    ("https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf",
     r"d:\Local LLM\models\Qwen3VL-4B-Instruct-Q4_K_M.gguf"),
]

for url, dest in files:
    name = os.path.basename(dest)
    existing = os.path.getsize(dest) if os.path.exists(dest) else 0
    req_head = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(req_head, timeout=30) as resp:
        total = int(resp.headers.get("Content-Length", "0"))
    if total > 0 and existing == total:
        print(f"[OK] Already downloaded {name} ({total/1e6:.1f} MB)", flush=True)
        continue
    headers = {}
    mode = "wb"
    if existing > 0 and existing < total:
        headers["Range"] = f"bytes={existing}-"
        mode = "ab"
        print(f"[RESUME] {name} from {existing/1e6:.1f} / {total/1e6:.1f} MB", flush=True)
    else:
        existing = 0
        print(f"[START] {name} ({total/1e6:.1f} MB)", flush=True)
    req = urllib.request.Request(url, headers=headers)
    t0 = time.time()
    done = existing
    next_pct = int((done * 100) / max(total, 1)) + 10
    with urllib.request.urlopen(req, timeout=60) as r, open(dest, mode) as f:
        while True:
            chunk = r.read(4 * 1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
            done += len(chunk)
            pct = int((done * 100) / max(total, 1))
            if pct >= next_pct or done == total:
                dt = max(time.time() - t0, 0.001)
                mb_s = (done - existing) / 1e6 / dt
                print(f"  {name}: {pct}% ({done/1e6:.1f}/{total/1e6:.1f} MB @ {mb_s:.1f} MB/s)", flush=True)
                next_pct = pct + 10
    print(f"[DONE] {name}", flush=True)