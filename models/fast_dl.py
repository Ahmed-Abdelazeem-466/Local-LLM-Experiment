"""Download the Qwen model with safe sequential resume and verification."""
from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf"
DEST = ROOT / "models" / "Qwen3VL-4B-Instruct-Q4_K_M.gguf"
HASH_KEY = "qwen3vl_4b_q4_k_m"


def _expected_hash() -> str | None:
    manifest_name = os.environ.get("DOWNLOAD_SHA256_MANIFEST")
    if not manifest_name:
        return None
    path = Path(manifest_name)
    if not path.is_absolute():
        path = ROOT / path
    with path.open("r", encoding="utf-8") as stream:
        values = json.load(stream)
    if not isinstance(values, dict):
        raise ValueError("DOWNLOAD_SHA256_MANIFEST must contain a JSON object")
    value = values.get(HASH_KEY)
    return str(value) if value is not None else None


def main() -> None:
    from tools.download_asset import download

    model_dir = Path(os.environ.get("MODEL_DIR", str(DEST.parent)))
    if not model_dir.is_absolute():
        model_dir = ROOT / model_dir
    destination = model_dir / DEST.name
    download(URL, destination, expected_sha256=_expected_hash())
    print(f"[OK] {destination}", flush=True)


if __name__ == "__main__":
    main()
