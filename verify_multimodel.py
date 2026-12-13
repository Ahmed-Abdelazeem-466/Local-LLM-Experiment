"""Compatibility entry point; runs the bounded USB-forwarded phone API audit.

Examples: python verify_multimodel.py basic --offline
          python verify_multimodel.py affinity --offline
Requires the existing Node runtime, not Pillow or fixed ADB forwards.
Results explicitly exclude physical first-audio-heard latency.
"""
from pathlib import Path
import os
import shutil
import subprocess
import sys


def main():
    root = Path(__file__).resolve().parent
    node = os.environ.get("NODE_PATH") or shutil.which("node")
    if not node:
        installed = Path(r"D:\Program Files\nodejs\node.exe")
        if installed.is_file():
            node = str(installed)
    if not node:
        raise SystemExit("Set NODE_PATH to the installed node executable.")
    return subprocess.run([node, str(root / "tools" / "phone-audit.mjs"), *sys.argv[1:]], cwd=root).returncode


if __name__ == "__main__":
    raise SystemExit(main())
