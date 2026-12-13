import concurrent.futures
import os
import threading
import time
import urllib.request

URL = "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf"
DEST = r"d:\Local LLM\models\Qwen3VL-4B-Instruct-Q4_K_M.gguf"
NUM_WORKERS = 8
SEGMENT_SIZE = 32 * 1024 * 1024  # 32 MiB per task

def main():
    req_head = urllib.request.Request(URL, method="HEAD")
    with urllib.request.urlopen(req_head, timeout=30) as resp:
        total = int(resp.headers["Content-Length"])

    existing = os.path.getsize(DEST) if os.path.exists(DEST) else 0
    # Keep already-downloaded clean bytes (floor to 4 MB safety boundary)
    valid_prefix = max(0, (existing - 4 * 1024 * 1024)) if existing < total else total
    if valid_prefix == total and total > 0:
        print(f"[OK] Already complete: {total/1e6:.1f} MB", flush=True)
        return

    mode = "r+b" if os.path.exists(DEST) else "wb"
    with open(DEST, mode) as f:
        f.truncate(total)

    print(f"[PARALLEL-8] Resuming from {valid_prefix/1e6:.1f} MB / {total/1e6:.1f} MB", flush=True)
    ranges = []
    pos = valid_prefix
    while pos < total:
        end = min(pos + SEGMENT_SIZE - 1, total - 1)
        ranges.append((pos, end))
        pos = end + 1

    lock = threading.Lock()
    downloaded = [valid_prefix]
    t0 = time.time()
    next_report = [int(valid_prefix * 100 / total) + 5]

    def fetch_segment(seg):
        start, end = seg
        for attempt in range(4):
            try:
                req = urllib.request.Request(URL, headers={"Range": f"bytes={start}-{end}"})
                with urllib.request.urlopen(req, timeout=45) as r:
                    cur = start
                    while cur <= end:
                        chunk = r.read(min(1024 * 1024, end - cur + 1))
                        if not chunk:
                            raise IOError("Premature EOF")
                        with lock:
                            with open(DEST, "r+b") as wf:
                                wf.seek(cur)
                                wf.write(chunk)
                            downloaded[0] += len(chunk)
                            pct = int(downloaded[0] * 100 / total)
                            if pct >= next_report[0] or downloaded[0] == total:
                                dt = max(time.time() - t0, 0.01)
                                speed = (downloaded[0] - valid_prefix) / 1e6 / dt
                                print(f"  Progress: {pct}% ({downloaded[0]/1e6:.1f}/{total/1e6:.1f} MB @ {speed:.1f} MB/s)", flush=True)
                                next_report[0] = pct + 5
                        cur += len(chunk)
                return
            except Exception as e:
                if attempt == 3:
                    raise
                time.sleep(1.5 * (attempt + 1))

    with concurrent.futures.ThreadPoolExecutor(max_workers=NUM_WORKERS) as ex:
        futs = [ex.submit(fetch_segment, seg) for seg in ranges]
        for fut in concurrent.futures.as_completed(futs):
            fut.result()

    final_sz = os.path.getsize(DEST)
    print(f"[DONE] Qwen3VL-4B-Instruct-Q4_K_M.gguf ({final_sz} / {total} bytes)", flush=True)

if __name__ == "__main__":
    main()
