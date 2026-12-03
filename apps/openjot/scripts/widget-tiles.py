"""Rebuild the home-screen widget pictures: the robot from each #1167 scene, on one flat colour per state.

The widget used to draw a full painted scene per state (bokeh, a rainy window, a room). The owner
asked for a minimal ground (2026-12-03): one flat colour per state that carries the mood, a faint
light behind the robot and a contact shadow under it. This script cuts the robot out of each scene
(read from git at SCENES_REF) and draws it on that ground, over the files in drawable-nodpi.

Run it from a throwaway venv under ~/.cache (rule 8), never from the repo:

    python3 -m venv ~/.cache/rembg-venv
    ~/.cache/rembg-venv/bin/pip install "rembg[cpu]" pillow numpy scipy
    ~/.cache/rembg-venv/bin/python apps/openjot/scripts/widget-tiles.py

The first run downloads rembg's isnet-general-use model (about 180 MB) into ~/.u2net.
"""

import io
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from rembg import new_session, remove
from scipy import ndimage

# The last commit with the painted scenes; the cut-outs always start from those, not from the tiles.
SCENES_REF = "b4dafca7"
RES = "apps/openjot/src-tauri/gen/android/app/src/main/res/drawable-nodpi"

# (top, bottom) of a gentle vertical gradient. White text sits top-left, so every top colour keeps
# at least 3:1 against white (the streak number is 28sp bold, large text); the script checks it.
GROUNDS = {
    "widget_streak_0": ("#5E687E", "#4A5266"),  # never started: calm slate
    "widget_streak_1": ("#E8711A", "#D9600E"),  # a streak: brand orange, deepening with the days
    "widget_streak_2": ("#E56A1A", "#D3570D"),
    "widget_streak_3": ("#E2621B", "#CD4E0C"),
    "widget_streak_4": ("#DE5A1C", "#C6450C"),
    "widget_streak_5": ("#D9501D", "#BE3B0C"),
    "widget_away_1": ("#18958C", "#117E76"),  # worried: teal
    "widget_away_2": ("#7257CF", "#5E43B8"),  # sad: purple
    "widget_away_3": ("#CC3A47", "#B12C39"),  # angry: red
    "widget_away_4": ("#2F86D1", "#2470B6"),  # frozen: ice blue
    "widget_away_5": ("#2A2D38", "#1C1E27"),  # ghost: near black
}

# streak_2's scene leaves a pocket of its purple sky between the head and the raised hand.
SKY_POCKETS = {"widget_streak_2"}


def hex_rgb(c):
    return np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)], float)


def contrast_with_white(rgb):
    c = rgb / 255
    c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    return 1.05 / (lum + 0.05)


def cut_alpha(name, cut):
    a = cut[..., 3] / 255
    a = np.clip((a - 0.25) / 0.6, 0, 1)  # drop the faint haze rembg keeps, keep soft edges
    if name in SKY_POCKETS:
        rgb = cut[..., :3] / 255
        mx, mn = rgb.max(-1), rgb.min(-1)
        sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        sky = (sat > 0.35) & (mx > 0.35) & (b >= r) & (b >= g * 0.9)
        a = np.where(ndimage.binary_dilation(sky, iterations=2), 0, a)
    # keep the robot and what it holds; drop small leftovers such as background flames
    labels, count = ndimage.label(a > 0.5)
    if count:
        sizes = ndimage.sum(np.ones_like(a), labels, range(1, count + 1))
        keep = np.isin(labels, 1 + np.where(sizes >= 0.08 * sizes.max())[0])
        a = a * ndimage.binary_dilation(keep, iterations=6)
    return a


def ground(name, a):
    h, w = a.shape
    top, bottom = (hex_rgb(c) for c in GROUNDS[name])
    t = np.linspace(0, 1, h)[:, None, None]
    bg = np.broadcast_to(top * (1 - t) + bottom * t, (h, w, 3)).copy()
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.3, h * 0.4, w * 1.0, h * 1.1), fill=36)
    glow = np.array(glow.filter(ImageFilter.GaussianBlur(70)), float)[..., None] / 255
    bg = bg * (1 - glow) + 255 * glow
    ys, xs = np.where(a > 0.5)
    x0, x1, yb = xs.min(), xs.max(), ys.max()
    shadow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shadow).ellipse(
        (x0 + (x1 - x0) * 0.1, yb - h * 0.03, x1 - (x1 - x0) * 0.1, yb + h * 0.03), fill=80
    )
    shadow = np.array(shadow.filter(ImageFilter.GaussianBlur(14)), float)[..., None] / 255
    return bg * (1 - shadow)


def main():
    root = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True
    ).stdout.strip()
    session = new_session("isnet-general-use")
    failed = False
    for name in GROUNDS:
        scene = subprocess.run(
            ["git", "-C", root, "show", f"{SCENES_REF}:{RES}/{name}.webp"],
            capture_output=True,
            check=True,
        ).stdout
        cut = remove(Image.open(io.BytesIO(scene)).convert("RGBA"), session=session)
        cut = np.array(cut.convert("RGBA")).astype(float)
        a = cut_alpha(name, cut)
        rgb = cut[..., :3] * a[..., None] + ground(name, a) * (1 - a[..., None])
        out = os.path.join(root, RES, f"{name}.webp")
        Image.fromarray(rgb.clip(0, 255).astype(np.uint8)).save(out, quality=88, method=6)
        ratio = contrast_with_white(hex_rgb(GROUNDS[name][0]))
        failed |= ratio < 3
        print(f"{name}: white on {GROUNDS[name][0]} {ratio:.2f}:1")
    if failed:
        sys.exit("a ground is below 3:1 against the white streak number")


if __name__ == "__main__":
    main()
