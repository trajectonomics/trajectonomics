"""Rebuild the crypto coin logos from docs/design/instrument-icons/manifest.json.

A holding shows its instrument's own picture when the app has one, and falls back to a ticker
badge when it does not (ADR 0015). This script downloads each coin's logo from
spothq/cryptocurrency-icons (CC0-1.0) at the commit the manifest pins, fits it to 96x96 and writes
static/instrument-icons/crypto/<symbol>.webp. Change the manifest, then run it; never edit a WebP
by hand.

Run it from apps/openjot (it needs Pillow and a network connection, and keeps its downloads under
~/.cache, never under /tmp):

    python3 scripts/instrument-icons.py

Pass a symbol to rebuild only that coin, or --force to redownload every logo after an upstream
change.
"""

import io
import json
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "docs" / "design" / "instrument-icons" / "manifest.json"
OUT_DIR = ROOT / "static" / "instrument-icons" / "crypto"
CACHE_DIR = Path.home() / ".cache" / "openjot-instrument-icons"
SIZE = (96, 96)
USER_AGENT = "OpenJot icon build (trajectonomics.com)"
BASE_URL = "https://raw.githubusercontent.com/spothq/cryptocurrency-icons"


def download(url: str, cache: Path) -> bytes:
    if cache.exists():
        return cache.read_bytes()
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(data)
    return data


def icon_bytes(data: bytes) -> bytes:
    with Image.open(io.BytesIO(data)) as source:
        image = source.convert("RGBA")
        # A coin logo is already a circle on transparency; keep the transparency, just fit the
        # square. WebP keeps the alpha channel.
        fitted = image.resize(SIZE, Image.LANCZOS)
    out = io.BytesIO()
    fitted.save(out, format="WEBP", quality=90, method=6)
    return out.getvalue()


def main() -> int:
    args = sys.argv[1:]
    force = "--force" in args
    only = {arg.upper() for arg in args if not arg.startswith("--")}
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    symbols = manifest["crypto"]
    if not symbols or len(set(symbols)) != len(symbols):
        print("the manifest's crypto list is empty or repeats a symbol", file=sys.stderr)
        return 1
    unknown = only - set(symbols)
    if unknown:
        print(f"not in the manifest: {', '.join(sorted(unknown))}", file=sys.stderr)
        return 1
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    manifest_mtime = MANIFEST.stat().st_mtime
    written = 0
    for symbol in symbols:
        if only and symbol not in only:
            continue
        lower = symbol.lower()
        target = OUT_DIR / f"{lower}.webp"
        if not force and target.exists() and target.stat().st_mtime >= manifest_mtime:
            continue
        url = f"{BASE_URL}/{manifest['commit']}/128/color/{lower}.png"
        data = download(url, CACHE_DIR / f"{lower}.png")
        target.write_bytes(icon_bytes(data))
        written += 1
    print(f"{len(symbols)} coin logos in {OUT_DIR.relative_to(ROOT)} ({written} written)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
