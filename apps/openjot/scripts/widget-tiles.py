"""Rebuild the home-screen widget pictures: the robot from each #1167 scene, on one flat colour per state.

The widget used to draw a full painted scene per state (bokeh, a rainy window, a room). The owner
asked for a minimal ground (2026-12-03): one flat colour per state that carries the mood, a faint
light behind the robot and a contact shadow under it. On 2026-12-05 the owner asked for a simpler
background like Duolingo's streak widgets, so each state also gets simple flat shapes, drawn here
and never by hand: a rounded hill under the robot, a sun, clouds (away) or sparkles (streak). The
shapes are set per state in SHAPES. This script cuts the robot out of each scene (read from git at
SCENES_REF) and draws it on that ground, over the files in drawable-nodpi.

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

# (top, bottom) of a gentle vertical gradient. White text sits top-left, so the ground there keeps
# at least 3:1 against white; the script checks the pixels behind the text area.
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

# Which flat shapes each state gets: a sun, and how many sparkles (streak) or clouds (away).
SHAPES = {
    "widget_streak_0": {"sun": True, "sparkles": 0, "clouds": 0},  # never started: no sparkles
    "widget_streak_1": {"sun": True, "sparkles": 2, "clouds": 0},
    "widget_streak_2": {"sun": True, "sparkles": 3, "clouds": 0},
    "widget_streak_3": {"sun": True, "sparkles": 3, "clouds": 0},
    "widget_streak_4": {"sun": True, "sparkles": 4, "clouds": 0},
    "widget_streak_5": {"sun": True, "sparkles": 5, "clouds": 0},
    "widget_away_1": {"sun": True, "sparkles": 0, "clouds": 1},
    "widget_away_2": {"sun": True, "sparkles": 0, "clouds": 2},
    "widget_away_3": {"sun": False, "sparkles": 0, "clouds": 3},
    "widget_away_4": {"sun": False, "sparkles": 0, "clouds": 3},
    "widget_away_5": {"sun": False, "sparkles": 0, "clouds": 3},
}

# Shape geometry, as fractions of the tile. Every shape stays outside the text area (left 70%,
# top 40%), because a lighter tint there would fail the 3:1 check.
HILL_TOP = 0.78  # the crest of the rounded hill, from the top; its sides fall away below it
HILL_SHADE = 0.14  # the hill is this much darker than the ground
SUN = (0.92, 0.62, 0.28)  # centre x, centre y, radius (radius is a fraction of the width)
SUN_TINT = 0.15  # the sun and clouds are this much lighter than the ground
CLOUDS = [(0.84, 0.20, 0.18), (0.12, 0.58, 0.18), (0.30, 0.72, 0.16)]  # x, y, width
CLOUD_TINT = 0.22
SPARKLES = [  # x, y, radius, all fractions of the width
    (0.86, 0.12, 0.06),
    (0.10, 0.52, 0.04),
    (0.93, 0.34, 0.035),
    (0.16, 0.72, 0.045),
    (0.27, 0.60, 0.05),
]
SPARKLE_TINT = 0.45
TEXT_W, TEXT_H = 0.7, 0.4  # the area the streak number and its line sit in
SS = 4  # supersampling factor for the flat shapes' edges

# streak_2's scene leaves a pocket of its purple sky between the head and the raised hand.
SKY_POCKETS = {"widget_streak_2"}


def hex_rgb(c):
    return np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)], float)


def contrast_with_white(rgb):
    c = rgb / 255
    c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lum = 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]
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


def shape_mask(w, h, draw):
    big = Image.new("L", (w * SS, h * SS), 0)
    draw(ImageDraw.Draw(big), lambda *v: [c * SS for c in v])
    return np.array(big.reduce(SS), float)[..., None] / 255


def sun_mask(w, h):
    cx, cy, r = SUN
    return shape_mask(
        w,
        h,
        lambda d, s: d.ellipse(s(cx * w - r * w, cy * h - r * w, cx * w + r * w, cy * h + r * w), fill=255),
    )


def hill_mask(w, h):
    # an ellipse whose top is the crest: 0.9 of the width to each side of the centre, 0.9 of the height down
    return shape_mask(
        w,
        h,
        lambda d, s: d.ellipse(s(-0.4 * w, HILL_TOP * h, 1.4 * w, HILL_TOP * h + 1.8 * h), fill=255),
    )


def cloud_mask(w, h, clouds):
    def draw(d, s):
        for x, y, size in clouds:
            x, y, c = x * w, y * h, size * w
            d.rounded_rectangle(
                s(x - 0.5 * c, y, x + 0.5 * c, y + 0.28 * c), radius=0.14 * c * SS, fill=255
            )
            d.ellipse(s(x - 0.38 * c, y - 0.2 * c, x - 0.02 * c, y + 0.18 * c), fill=255)
            d.ellipse(s(x - 0.12 * c, y - 0.34 * c, x + 0.24 * c, y + 0.02 * c), fill=255)
            d.ellipse(s(x + 0.14 * c, y - 0.12 * c, x + 0.42 * c, y + 0.16 * c), fill=255)

    return shape_mask(w, h, draw)


def sparkle_mask(w, h, sparkles):
    def draw(d, s):
        for x, y, r in sparkles:
            x, y, r = x * w, y * h, r * w
            k = 0.2  # how narrow the star's waist is
            points = [
                (x, y - r), (x + k * r, y - k * r), (x + r, y), (x + k * r, y + k * r),
                (x, y + r), (x - k * r, y + k * r), (x - r, y), (x - k * r, y - k * r),
            ]  # fmt: skip
            d.polygon(s(*[c for p in points for c in p]), fill=255)

    return shape_mask(w, h, draw)


def tint(bg, k):
    return bg + (255 - bg) * k


def blend(bg, layer, mask):
    return bg * (1 - mask) + layer * mask


def ground(name, a):
    h, w = a.shape
    top, bottom = (hex_rgb(c) for c in GROUNDS[name])
    t = np.linspace(0, 1, h)[:, None, None]
    bg = np.broadcast_to(top * (1 - t) + bottom * t, (h, w, 3)).copy()
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.3, h * 0.4, w * 1.0, h * 1.1), fill=36)
    glow = np.array(glow.filter(ImageFilter.GaussianBlur(70)), float)[..., None] / 255
    bg = bg * (1 - glow) + 255 * glow
    shapes = SHAPES[name]
    if shapes["sun"]:
        bg = blend(bg, tint(bg, SUN_TINT), sun_mask(w, h))
    bg = blend(bg, bg * (1 - HILL_SHADE), hill_mask(w, h))
    if shapes["clouds"]:
        bg = blend(bg, tint(bg, CLOUD_TINT), cloud_mask(w, h, CLOUDS[: shapes["clouds"]]))
    if shapes["sparkles"]:
        bg = blend(bg, tint(bg, SPARKLE_TINT), sparkle_mask(w, h, SPARKLES[: shapes["sparkles"]]))
    ys, xs = np.where(a > 0.5)
    x0, x1, yb = xs.min(), xs.max(), ys.max()
    shadow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shadow).ellipse(
        (x0 + (x1 - x0) * 0.1, yb - h * 0.03, x1 - (x1 - x0) * 0.1, yb + h * 0.03), fill=80
    )
    shadow = np.array(shadow.filter(ImageFilter.GaussianBlur(14)), float)[..., None] / 255
    return bg * (1 - shadow)


def text_area_worst_contrast(bg, a):
    h, w = a.shape
    area = (slice(0, int(TEXT_H * h)), slice(0, int(TEXT_W * w)))
    behind = bg[area][a[area] < 0.5]  # the ground the streak number sits on, not the robot
    ratios = contrast_with_white(behind)
    worst = np.unravel_index(np.argmin(ratios), ratios.shape)
    return ratios.min(), behind[worst]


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
        bg = ground(name, a)
        rgb = cut[..., :3] * a[..., None] + bg * (1 - a[..., None])
        out = os.path.join(root, RES, f"{name}.webp")
        Image.fromarray(rgb.clip(0, 255).astype(np.uint8)).save(out, quality=88, method=6)
        ratio, worst = text_area_worst_contrast(bg, a)
        failed |= ratio < 3
        print(f"{name}: white on the text area {ratio:.2f}:1 (worst pixel {worst.round().astype(int)})")
    if failed:
        sys.exit("a ground is below 3:1 against the white streak number in the text area")


if __name__ == "__main__":
    main()
