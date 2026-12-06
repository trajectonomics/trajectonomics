"""Rebuild the home-screen widget pictures: the robot on one flat colour per state.

The widget draws one picture per state, in two shapes: a square 600x600 tile for a widget below
1.5:1 and a wide 1200x600 tile from 1.5:1 up (MooWidget.kt picks it from the widget's size). The
owner asked for a minimal ground (2026-12-03): one flat colour per state that carries the mood, a
faint light behind the robot. On 2026-12-05 the owner asked for a simpler background like
Duolingo's streak widgets, so each state also gets simple flat shapes, drawn here and never by
hand: a rounded hill under the robot, a sun, clouds (away) or sparkles (streak). The shapes are set
per state in SHAPES and re-laid for the wide canvas in SHAPE_GEOMETRY.

The robot comes from two places. Six states have full-body art (the never-started state and the
five away states) in scripts/widget-art/: the script cuts it out of its plain background, trims it
to the alpha box and scales it to stand on the hill from antenna to feet. The five streak states
still cut the robot out of their #1167 scene (read from git at SCENES_REF), scale it to
ROBOT_SCALE of the size it had in the scene and stand it behind the hill, so a wide widget never
crops the picture down to its head. It writes both tiles for all eleven states over the files in
drawable-nodpi.

The script proves what a widget cannot survive without, and fails otherwise:
- the ground behind the white streak number keeps at least 3:1 against white (top-left 70% by
  40% on the square tile, 55% by 40% on the wide one, sampled pixel by pixel);
- every centerCrop the widget can make keeps at least MIN_VISIBLE_H of the crop's height as
  visible robot (not covered by the hill), and a full-body tile keeps its lowest visible pixel
  (the feet) inside the crop: 1:1 and 1:2 of the square tile (the tall widget trims the sides),
  2:1 and 1.5:1 of the wide one (the 1.5:1 widget trims the sides of the 2:1 picture);
- every crop keeps the robot's head and at least 60% of its visible body: the side trims keep at
  least 60% of the head's width; no crop may cut the head off vertically.

Run it from a throwaway venv under ~/.cache (rule 8), never from the repo:

    python3 -m venv ~/.cache/rembg-venv
    ~/.cache/rembg-venv/bin/pip install "rembg[cpu]" pillow numpy scipy
    ~/.cache/rembg-venv/bin/python apps/openjot/scripts/widget-tiles.py

`--measure-old` instead prints what the visible-height check measures on the six
head-and-shoulders tiles the old script made, the numbers behind MIN_VISIBLE_H.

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

# The six states with new full-body art, relative to the repo root, made 2026-12-06 (see
# scripts/widget-art/README.md). Every other state still cuts the robot out of its #1167 scene.
ART = {
    "widget_streak_0": "apps/openjot/scripts/widget-art/widget_streak_0.webp",
    "widget_away_1": "apps/openjot/scripts/widget-art/widget_away_1.webp",
    "widget_away_2": "apps/openjot/scripts/widget-art/widget_away_2.webp",
    "widget_away_3": "apps/openjot/scripts/widget-art/widget_away_3.webp",
    "widget_away_4": "apps/openjot/scripts/widget-art/widget_away_4.webp",
    "widget_away_5": "apps/openjot/scripts/widget-art/widget_away_5.webp",
}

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

# The square tile a 2x2 widget draws, and the wide tile a widget from 1.5:1 up draws. The scene
# robot is scaled to ROBOT_SCALE of the size it had in the scene and stands behind the hill: the
# hill is drawn over the cut edge of its body, so it reads as standing behind it. The full-body
# robot stands on the hill instead: its antenna is at HEAD_TOP and its feet sit FEET_SINK below
# the hill's surface at its x, so the hill hides only the soles. The head's top stays below the
# top-left text. ROBOT_X is the robot's centre, from the tile's left.
LAYOUTS = {"square": (600, 600), "wide": (1200, 600)}
SUFFIX = {"square": "", "wide": "_wide"}
ROBOT_SCALE = 0.72
ROBOT_X = {"square": 0.58, "wide": 0.72}
HEAD_TOP = 0.42
FEET_SINK = 0.02  # full-body states: the feet sink this much of the tile height into the hill
HILL_TOP = 0.78  # the crest, unless a cut-out needs it moved up to hide the cut edge
HILL_SHADE = 0.14  # the hill is this much darker than the ground
HILL_COVER = 0.03  # how much of the robot's height the hill hides, so its cut edge never shows
HILL_COVER_MIN = 6  # ... and at least this many pixels, however small the cut-out is

# Shape geometry, per layout: sun (centre x, centre y, radius), clouds and sparkles (x, y, size).
# Sizes are fractions of the tile's shorter side, so a shape keeps its size on the wide tile.
# Every shape stays out of the text area, because a lighter tint there would fail the 3:1 check.
SHAPE_GEOMETRY = {
    "square": {
        "sun": (0.92, 0.62, 0.28),
        "clouds": [(0.84, 0.20, 0.18), (0.12, 0.58, 0.18), (0.30, 0.72, 0.16)],
        "sparkles": [
            (0.86, 0.12, 0.06),
            (0.10, 0.52, 0.04),
            (0.93, 0.34, 0.035),
            (0.16, 0.72, 0.045),
            (0.27, 0.60, 0.05),
        ],
    },
    "wide": {
        "sun": (0.78, 0.64, 0.28),  # behind the robot, which stands at 72% of the width
        "clouds": [(0.86, 0.18, 0.18), (0.10, 0.58, 0.18), (0.44, 0.76, 0.16)],
        "sparkles": [
            (0.86, 0.12, 0.06),
            (0.08, 0.55, 0.04),
            (0.94, 0.30, 0.035),
            (0.14, 0.74, 0.045),
            (0.30, 0.62, 0.05),
        ],
    },
}
SUN_TINT = 0.15  # the sun and clouds are this much lighter than the ground
CLOUD_TINT = 0.22
SPARKLE_TINT = 0.45

# The area the streak number and its line sit in (the layout holds the status to 70% of the width;
# the wide check stays inside that), and the crops the widget really shows for each tile.
TEXT_W = {"square": 0.70, "wide": 0.55}
TEXT_H = 0.4
CROPS = {
    "square": (("1:1", 1.0), ("1:2", 0.5)),
    "wide": (("2:1", 2.0), ("1.5:1", 1.5)),
}
HEAD_BAND = 0.35  # the head is the top third or so of the robot's visible height
MIN_BODY = 0.60  # a crop keeps at least this much of the robot's visible height
# Every crop keeps at least this much of its height as visible robot, so no tile can show only a
# head above the hill. Measured as visible pixels / crop height, the worst crop of each tile:
#   full-body art: 222 px (0.37) square, 237 px (0.40) wide;
#   streak scenes: 221 px (0.37, streak_2) to 240 px (0.40);
#   old head-and-shoulders tiles: streak_0 0.32, away_1 0.38/0.40, away_2 0.39/0.41,
#   away_3 0.36/0.37, away_4 0.25, away_5 0.31 (square/wide).
# 0.35 fails the old streak_0, away_4 and away_5. The old away_1..3 stay above it: a chest-up cut
# is tall in the frame, and this height alone cannot fail them while streak_2 (0.37) has to pass;
# the art states get the stricter feet-in-crop check instead.
MIN_VISIBLE_H = 0.35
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


def art_cut(name, root, session):
    """The full-body art cut out of its plain background and trimmed to the alpha box."""
    art = Image.open(os.path.join(root, ART[name])).convert("RGBA")
    cut = np.array(remove(art, session=session).convert("RGBA")).astype(float)
    alpha = cut_alpha(name, cut)
    layer = Image.fromarray(np.dstack([cut[..., :3], alpha[..., None] * 255]).astype(np.uint8))
    ys, xs = np.where(alpha > 0)
    return layer.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def scene_cut(name, root, session):
    """The robot cut out of its #1167 scene at SCENES_REF, scaled to ROBOT_SCALE."""
    scene = subprocess.run(
        ["git", "-C", root, "show", f"{SCENES_REF}:{RES}/{name}.webp"],
        capture_output=True,
        check=True,
    ).stdout
    cut = remove(Image.open(io.BytesIO(scene)).convert("RGBA"), session=session)
    cut = np.array(cut.convert("RGBA")).astype(float)
    alpha = cut_alpha(name, cut)
    robot = Image.fromarray(np.dstack([cut[..., :3], alpha[..., None] * 255]).astype(np.uint8))
    size = round(robot.width * ROBOT_SCALE)
    return robot.resize((size, size), Image.LANCZOS)


def shape_mask(w, h, draw):
    big = Image.new("L", (w * SS, h * SS), 0)
    draw(ImageDraw.Draw(big), lambda *v: [c * SS for c in v])
    return np.array(big.reduce(SS), float)[..., None] / 255


def sun_mask(w, h, geom):
    cx, cy, r = geom["sun"]
    r *= min(w, h)
    return shape_mask(
        w,
        h,
        lambda d, s: d.ellipse(s(cx * w - r, cy * h - r, cx * w + r, cy * h + r), fill=255),
    )


def hill_mask(w, h, crest):
    # an ellipse whose top is the crest: 0.9 of the width to each side of the centre, 0.9 of the height down
    return shape_mask(
        w,
        h,
        lambda d, s: d.ellipse(s(-0.4 * w, crest, 1.4 * w, crest + 1.8 * h), fill=255),
    )


def cloud_mask(w, h, clouds):
    def draw(d, s):
        for x, y, size in clouds:
            x, y, c = x * w, y * h, size * min(w, h)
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
            x, y, r = x * w, y * h, r * min(w, h)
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


def ground(name, w, h, layout):
    top, bottom = (hex_rgb(c) for c in GROUNDS[name])
    t = np.linspace(0, 1, h)[:, None, None]
    bg = np.broadcast_to(top * (1 - t) + bottom * t, (h, w, 3)).copy()
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.3, h * 0.4, w * 1.0, h * 1.1), fill=36)
    glow = np.array(glow.filter(ImageFilter.GaussianBlur(70)), float)[..., None] / 255
    bg = bg * (1 - glow) + 255 * glow
    geom = SHAPE_GEOMETRY[layout]
    shapes = SHAPES[name]
    if shapes["sun"]:
        bg = blend(bg, tint(bg, SUN_TINT), sun_mask(w, h, geom))
    if shapes["clouds"]:
        bg = blend(bg, tint(bg, CLOUD_TINT), cloud_mask(w, h, geom["clouds"][: shapes["clouds"]]))
    if shapes["sparkles"]:
        bg = blend(bg, tint(bg, SPARKLE_TINT), sparkle_mask(w, h, geom["sparkles"][: shapes["sparkles"]]))
    return bg


def place_robot(layer, w, h, cx):
    """The scaled robot on a w x h transparent canvas, centred at cx and with its head at HEAD_TOP."""
    alpha = np.array(layer)[..., 3]
    ys, xs = np.where(alpha > 12)  # ignore the faint fringe when measuring
    px = round(cx * w - (xs.min() + xs.max()) / 2)
    py = round(HEAD_TOP * h - ys.min())
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.alpha_composite(layer, (px, py))
    rgba = np.array(canvas).astype(float)
    return rgba[..., :3], rgba[..., 3] / 255


def hill_rise(w, h, x):
    """How far the hill's surface sits below its crest at x, for a crest-relative ellipse."""
    rx, ry = 0.9 * w, 0.9 * h
    dx = abs(x - w / 2)
    if dx >= rx:
        return ry
    return ry * (1 - np.sqrt(1 - (dx / rx) ** 2))


def place_art(robot, layout):
    """Stand the full-body robot on the hill: antenna at HEAD_TOP, feet FEET_SINK into it.

    The cut-out is trimmed to its alpha box, so its height is the whole robot. The hill's crest
    stays HILL_TOP for these states; its surface at the robot's x is a little below the crest on
    the wide tile, and the feet go FEET_SINK below that. Returns the placed robot and the crest.
    """
    w, h = LAYOUTS[layout]
    crest = HILL_TOP * h
    surface = crest + hill_rise(w, h, ROBOT_X[layout] * w)
    span = surface + FEET_SINK * h - HEAD_TOP * h
    scale = span / robot.height
    size = (max(1, round(robot.width * scale)), max(1, round(robot.height * scale)))
    return place_robot(robot.resize(size, Image.LANCZOS), w, h, ROBOT_X[layout]), crest


def hill_crest(alpha, w, h):
    """The crest that hides the robot's cut edge at every x its body touches the bottom.

    HILL_TOP is enough for a tall cut-out; a smaller robot needs the hill moved up, never the
    robot enlarged. The hill falls away to the sides, so the crest clears the lowest rise over
    the body's bottom edge.
    """
    ys, xs = np.where(alpha > 0.5)
    top, bottom = ys.min(), ys.max()
    edge = xs[ys >= bottom - 2]
    rise = max(hill_rise(w, h, int(edge.min())), hill_rise(w, h, int(edge.max())))
    cover = max(HILL_COVER_MIN, round((bottom - top) * HILL_COVER))
    return min(HILL_TOP * h, bottom - cover - rise)


def compose(name, w, h, layout, robot_rgb, alpha, crest):
    bg = ground(name, w, h, layout)
    art = robot_rgb * alpha[..., None] + bg * (1 - alpha[..., None])
    hill = hill_mask(w, h, crest)
    art = blend(art, bg * (1 - HILL_SHADE), hill)
    return art, hill


def text_area_contrast(art, alpha, w, h, layout):
    area = (slice(0, int(TEXT_H * h)), slice(0, int(TEXT_W[layout] * w)))
    behind = art[area][alpha[area] < 0.5]  # the ground the streak number sits on, not the robot
    ratios = contrast_with_white(behind)
    worst = np.unravel_index(np.argmin(ratios), ratios.shape)
    return ratios.min(), behind[worst]


def crop_box(w, h, aspect):
    """The rectangle centerCrop keeps from a w x h picture for a widget of this aspect."""
    if w / h > aspect:
        cw = round(h * aspect)
        left = (w - cw) // 2
        return left, 0, left + cw, h
    ch = round(w / aspect)
    top = (h - ch) // 2
    return 0, top, w, top + ch


def framing(alpha, hill, w, h, aspect):
    """What one centerCrop keeps: the head, the visible body, its height and the feet.

    The tall and 1.5:1 crops trim the sides by design (the robot stands right of the centre, so
    the top-left text has room), so the head keeps at least MIN_BODY of its width and all of its
    height; a crop may never cut the head off vertically. The visible height is the robot not
    covered by the hill inside the crop, and the feet are its lowest visible pixel, so a full-body
    tile proves the feet are inside the crop too.
    """
    visible = alpha * (1 - hill[..., 0])
    ys, xs = np.where(visible > 0.5)
    top, bottom = ys.min(), ys.max()
    head = visible > 0.5
    head &= np.arange(h)[:, None] <= top + HEAD_BAND * (bottom - top)
    hy, hx = np.where(head)
    left, crop_top, right, crop_bottom = crop_box(w, h, aspect)
    head_kept = max(0, min(hx.max(), right - 1) - max(hx.min(), left) + 1) / (hx.max() - hx.min() + 1)
    head_in = head_kept >= MIN_BODY and hy.min() >= crop_top and hy.max() < crop_bottom
    kept = max(0, min(bottom, crop_bottom - 1) - max(top, crop_top) + 1)
    inner = visible[crop_top:crop_bottom, left:right] > 0.5
    in_y = np.where(inner)[0]
    visible_h = 0 if not len(in_y) else in_y.max() - in_y.min() + 1
    feet_in = left <= xs[-1] < right and crop_top <= ys[-1] < crop_bottom
    return head_in, head_kept, kept / (bottom - top + 1), visible_h, feet_in


def crop_checks(alpha, hill, w, h, layout, full_body):
    """Run the framing and visible-height checks over one tile's CROPS.

    A full-body tile also keeps its feet (lowest visible pixel) inside every crop. Returns the
    overall pass and one printed label per crop.
    """
    ok = True
    checks = []
    for label, aspect in CROPS[layout]:
        _, crop_top, _, crop_bottom = crop_box(w, h, aspect)
        crop_h = crop_bottom - crop_top
        head_in, head_kept, kept, visible_h, feet_in = framing(alpha, hill, w, h, aspect)
        ok &= head_in and kept >= MIN_BODY and visible_h >= MIN_VISIBLE_H * crop_h
        ok &= (not full_body) or feet_in
        head = f"head {head_kept:.0%}" if head_in else "HEAD CLIPPED"
        feet = ", feet out" if full_body and not feet_in else ""
        checks.append(
            f"{label} {head}, body {kept:.0%}, visible {visible_h}px "
            f"({visible_h / crop_h:.0%}){feet}"
        )
    return ok, checks


def measure_old(root, session):
    """Print what the visible-height check measures on the old head-and-shoulders tiles.

    The old script cut these six states out of their #1167 scene at ROBOT_SCALE, put the head at
    HEAD_TOP and moved the hill crest up to hide the cut edge. These are the numbers those tiles
    would report; they have no feet, so only the visible-height check is measured.
    """
    for name in ART:
        robot = scene_cut(name, root, session)
        print(f"{name}:")
        for layout, (w, h) in LAYOUTS.items():
            robot_rgb, a = place_robot(robot, w, h, ROBOT_X[layout])
            crest = hill_crest(a, w, h)
            _, hill = compose(name, w, h, layout, robot_rgb, a, crest)
            for label, aspect in CROPS[layout]:
                _, crop_top, _, crop_bottom = crop_box(w, h, aspect)
                crop_h = crop_bottom - crop_top
                _, _, _, visible_h, _ = framing(a, hill, w, h, aspect)
                verdict = "fail" if visible_h < MIN_VISIBLE_H * crop_h else "pass"
                print(
                    f"  {layout}/{label}: visible {visible_h}px of {crop_h}px "
                    f"({visible_h / crop_h:.0%}, MIN_VISIBLE_H {MIN_VISIBLE_H:.0%}: {verdict})"
                )


def main():
    root = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True
    ).stdout.strip()
    session = new_session("isnet-general-use")
    if "--measure-old" in sys.argv[1:]:
        measure_old(root, session)
        return
    failed = False
    for name in GROUNDS:
        full_body = name in ART
        robot = art_cut(name, root, session) if full_body else scene_cut(name, root, session)
        placed = {}
        crests = {}
        for layout, (w, h) in LAYOUTS.items():
            if full_body:
                placed[layout], crests[layout] = place_art(robot, layout)
            else:
                placed[layout] = place_robot(robot, w, h, ROBOT_X[layout])
                # The hill line is per layout: the wide hill falls away over a longer span, so
                # its crest sits a little higher to hide the same cut edge.
                crests[layout] = hill_crest(placed[layout][1], w, h)
        for layout, (w, h) in LAYOUTS.items():
            robot_rgb, a = placed[layout]
            art, hill = compose(name, w, h, layout, robot_rgb, a, crests[layout])
            out = os.path.join(root, RES, f"{name}{SUFFIX[layout]}.webp")
            Image.fromarray(art.clip(0, 255).astype(np.uint8)).save(out, quality=88, method=6)
            ratio, worst = text_area_contrast(art, a, w, h, layout)
            failed |= ratio < 3
            ok, checks = crop_checks(a, hill, w, h, layout, full_body)
            failed |= not ok
            print(
                f"{name}{SUFFIX[layout]}: white on the text area {ratio:.2f}:1 "
                f"(worst pixel {worst.round().astype(int)}); {'; '.join(checks)}"
            )
    if failed:
        sys.exit(
            "a ground is below 3:1 against white, or a widget crop would cut the robot's body, "
            "show less than MIN_VISIBLE_H of its height, or cut its feet off"
        )


if __name__ == "__main__":
    main()
