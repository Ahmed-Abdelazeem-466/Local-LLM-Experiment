import concurrent.futures
import os
import tarfile
import threading
import time
import urllib.request

BASE = r"d:\Local LLM\multimodel"
os.makedirs(BASE, exist_ok=True)

ITEMS = [
    ("https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-android-static-link-onnxruntime.tar.bz2",
     os.path.join(BASE, "sherpa-onnx-android.tar.bz2"), True),
    ("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2",
     os.path.join(BASE, "piper-lessac.tar.bz2"), True),
    ("https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf",
     os.path.join(BASE, "mmproj-smolvlm2-500m-q8_0.gguf"), False),
    ("https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/SmolVLM2-500M-Video-Instruct-Q8_0.gguf",
     os.path.join(BASE, "smolvlm2-500m-q8_0.gguf"), False),
    ("https://huggingface.co/LiquidAI/LFM2-1.2B-GGUF/resolve/main/LFM2-1.2B-Q4_K_M.gguf",
     os.path.join(BASE, "lfm2-1.2b-q4_k_m.gguf"), False),
]

def download_parallel(url, dest):
    name = os.path.basename(dest)
    req_head = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(req_head, timeout=30) as resp:
        total = int(resp.headers["Content-Length"])
        accept_ranges = resp.headers.get("Accept-Ranges", "")

    if os.path.exists(dest) and os.path.getsize(dest) == total and total > 0:
        print(f"[SKIP] {name} already complete ({total/1e6:.1f} MB)", flush=True)
        return

    print(f"[GET] {name} ({total/1e6:.1f} MB)", flush=True)
    t0 = time.time()

    if total < 45 * 1024 * 1024 or "bytes" not in accept_ranges.lower():
        with urllib.request.urlopen(url, timeout=60) as r, open(dest, "wb") as f:
            done = 0
            while True:
                chunk = r.read(2 * 1024 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                done += len(chunk)
        dt = max(time.time() - t0, 0.01)
        print(f"[DONE] {name} ({total/1e6:.1f} MB @ {total/1e6/dt:.1f} MB/s)", flush=True)
        return

    with open(dest, "wb") as f:
        f.truncate(total)

    seg_sz = 16 * 1024 * 1024
    ranges = []
    pos = 0
    while pos < total:
        end = min(pos + seg_sz - 1, total - 1)
        ranges.append((pos, end))
        pos = end + 1

    lock = threading.Lock()
    downloaded = [0]
    next_pct = [15]

    def worker(seg):
        s, e = seg
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={"Range": f"bytes={s}-{e}"})
                with urllib.request.urlopen(req, timeout=45) as r:
                    cur = s
                    while cur <= e:
                        buf = r.read(min(1024 * 1024, e - cur + 1))
                        if not buf:
                            raise IOError("Premature EOF")
                        with lock:
                            with open(dest, "r+b") as wf:
                                wf.seek(cur)
                                wf.write(buf)
                            downloaded[0] += len(buf)
                            pct = int(downloaded[0] * 100 / total)
                            if pct >= next_pct[0] or downloaded[0] == total:
                                dt = max(time.time() - t0, 0.01)
                                print(f"  {name}: {pct}% ({downloaded[0]/1e6:.1f}/{total/1e6:.1f} MB @ {downloaded[0]/1e6/dt:.1f} MB/s)", flush=True)
                                next_pct[0] = pct + 15
                        cur += len(buf)
                return
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(1.5 * (attempt + 1))

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for fut in concurrent.futures.as_completed([ex.submit(worker, seg) for seg in ranges]):
            fut.result()
    dt = max(time.time() - t0, 0.01)
    print(f"[DONE] {name} ({total/1e6:.1f} MB @ {total/1e6/dt:.1f} MB/s)", flush=True)

for url, dest, should_extract in ITEMS:
    download_parallel(url, dest)
    if should_extract:
        marker = dest + ".extracted"
        if not os.path.exists(marker):
            print(f"[EXTRACT] {os.path.basename(dest)}...", flush=True)
            with tarfile.open(dest, "r:bz2") as tf:
                tf.extractall(BASE)
            with open(marker, "w") as mf:
                mf.write("ok")
            print(f"[EXTRACTED] {os.path.basename(dest)}", flush=True)

print("ALL_DOWNLOADS_COMPLETE", flush=True)
