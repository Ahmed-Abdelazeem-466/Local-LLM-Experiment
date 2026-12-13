"""Download the two Qwen model files with strict hash verification."""
from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    ("qwen3vl_mmproj", "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf", "mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf"),
    ("qwen3vl_4b_q4_k_m", "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf", "Qwen3VL-4B-Instruct-Q4_K_M.gguf"),
)


def _hashes() -> dict[str, str]:
    manifest_name = os.environ.get("DOWNLOAD_SHA256_MANIFEST")
    if not manifest_name:
        return {}
    path = Path(manifest_name)
    if not path.is_absolute():
        path = ROOT / path
    with path.open("r", encoding="utf-8") as stream:
        values = json.load(stream)
    if not isinstance(values, dict):
        raise ValueError("DOWNLOAD_SHA256_MANIFEST must contain a JSON object")
    return {str(key): str(value) for key, value in values.items()}


def main() -> None:
    from tools.download_asset import download

    model_dir = Path(os.environ.get("MODEL_DIR", str(ROOT / "models")))
    if not model_dir.is_absolute():
        model_dir = ROOT / model_dir
    hashes = _hashes()
    for key, url, filename in FILES:
        destination = model_dir / filename
        print(f"[GET] {filename}", flush=True)
        download(url, destination, expected_sha256=hashes.get(key))
    print("ALL_MODEL_DOWNLOADS_COMPLETE", flush=True)


if __name__ == "__main__":
    main()
