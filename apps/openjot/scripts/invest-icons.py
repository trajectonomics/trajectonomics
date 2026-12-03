"""Rebuild the investment-app icons from docs/design/invest-icons/manifest.json.

Every investment app is a Wallet with its own badge, and the badge shows the app's real Google
Play icon, used only to identify the person's own account there (ADR 0011's rule, ADR 0013). This
script downloads each manifest entry's `iconUrl`, fits it to 144x144 and writes
static/invest-icons/<id>.webp. Change the manifest, then run it; never edit a WebP by hand.

Run it from apps/openjot (it needs Pillow and a network connection, and keeps its downloads under
~/.cache, never under /tmp):

    python3 scripts/invest-icons.py

Pass --force to redownload every icon after an upstream icon change.
"""

import io
import json
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "docs" / "design" / "invest-icons" / "manifest.json"
OUT_DIR = ROOT / "static" / "invest-icons"
CACHE_DIR = Path.home() / ".cache" / "openjot-invest-icons"
SIZE = (144, 144)
USER_AGENT = "OpenJot icon build (trajectonomics.com)"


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
        # A Play icon is full-bleed; flatten any transparency on white, then cover the square.
        background = Image.new("RGBA", image.size, (255, 255, 255, 255))
        background.alpha_composite(image)
        fitted = background.convert("RGB").resize(SIZE, Image.LANCZOS)
    out = io.BytesIO()
    fitted.save(out, format="WEBP", quality=90, method=6)
    return out.getvalue()


def main() -> int:
    force = "--force" in sys.argv[1:]
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    icons = manifest["icons"]
    if len(icons) != 58:
        print(f"manifest names {len(icons)} icons, expected 58", file=sys.stderr)
        return 1
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    manifest_mtime = MANIFEST.stat().st_mtime
    written = 0
    for entry in icons:
        app_id = entry["id"]
        target = OUT_DIR / f"{app_id}.webp"
        if not force and target.exists() and target.stat().st_mtime >= manifest_mtime:
            continue
        data = download(entry["iconUrl"], CACHE_DIR / f"{app_id}.png")
        target.write_bytes(icon_bytes(data))
        written += 1
    print(f"{len(icons)} icons in {OUT_DIR.relative_to(ROOT)} ({written} written)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
