"""Download the multimodel assets listed here with safe verification."""
from __future__ import annotations

import json
import os
import tarfile
from pathlib import Path
from typing import Optional


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BASE = ROOT / "multimodel"

# Hashes are intentionally absent: provide them through DOWNLOAD_SHA256_MANIFEST
# (a JSON object keyed by this item's key) or an explicit sha256_url in a local
# adaptation. The shared helper fails closed when neither is available.
ITEMS = (
    ("sherpa_android", "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-android-static-link-onnxruntime.tar.bz2", "sherpa-onnx-android.tar.bz2", True),
    ("piper_lessac", "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2", "piper-lessac.tar.bz2", True),
    ("smolvlm_mmproj", "https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf", "mmproj-smolvlm2-500m-q8_0.gguf", False),
    ("smolvlm", "https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/SmolVLM2-500M-Video-Instruct-Q8_0.gguf", "smolvlm2-500m-q8_0.gguf", False),
    ("lfm2", "https://huggingface.co/LiquidAI/LFM2-1.2B-GGUF/resolve/main/LFM2-1.2B-Q4_K_M.gguf", "lfm2-1.2b-q4_k_m.gguf", False),
)


def _hashes() -> dict[str, str]:
    manifest = os.environ.get("DOWNLOAD_SHA256_MANIFEST")
    if not manifest:
        return {}
    path = Path(manifest)
    if not path.is_absolute():
        path = ROOT / path
    with path.open("r", encoding="utf-8") as stream:
        value = json.load(stream)
    if not isinstance(value, dict):
        raise ValueError("DOWNLOAD_SHA256_MANIFEST must contain a JSON object")
    return {str(key): str(item) for key, item in value.items()}


def _safe_extract(archive: Path, base: Path) -> None:
    base_resolved = base.resolve()
    with tarfile.open(archive, "r:bz2") as source:
        for member in source.getmembers():
            target = (base / member.name).resolve()
            if os.path.commonpath((str(base_resolved), str(target))) != str(base_resolved):
                raise RuntimeError(f"refusing archive path outside destination: {member.name}")
            if member.issym() or member.islnk():
                raise RuntimeError(f"refusing archive link: {member.name}")
        source.extractall(base)


def main() -> None:
    from tools.download_asset import download

    base = Path(os.environ.get("MULTIMODEL_DIR", str(DEFAULT_BASE)))
    if not base.is_absolute():
        base = ROOT / base
    base.mkdir(parents=True, exist_ok=True)
    hashes = _hashes()
    for key, url, filename, extract in ITEMS:
        destination = base / filename
        print(f"[GET] {filename}", flush=True)
        download(url, destination, expected_sha256=hashes.get(key))
        if extract:
            marker = Path(str(destination) + ".extracted")
            if not marker.exists():
                print(f"[EXTRACT] {filename}", flush=True)
                _safe_extract(destination, base)
                marker.write_text("ok\n", encoding="utf-8")
    print("ALL_DOWNLOADS_COMPLETE", flush=True)


if __name__ == "__main__":
    main()
