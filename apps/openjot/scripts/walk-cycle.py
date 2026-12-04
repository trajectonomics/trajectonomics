#!/usr/bin/env python3
"""Builds static/mascot/robot/walk.webp, the robot's looping walk, from scripts/walk-sheet.jpg.

walk-sheet.jpg is an 8-frame walk-cycle sprite sheet (4 columns x 2 rows, read left to
right, then top to bottom) drawn by Muse Wonder 1.0 from the robot's own poses, on a flat
chroma green. The robot faces right; the app mirrors it to walk left.

This script keys out the green, lines every frame up on the same feet line and the same
head centre (so the robot does not jitter on the spot), crops all frames to one box and
writes a looping animated WebP. Re-run it after replacing the sheet; never edit walk.webp
by hand.

    python3 apps/openjot/scripts/walk-cycle.py

Needs Pillow and NumPy.
"""

from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
SHEET = HERE / "walk-sheet.jpg"
OUT = HERE.parent / "static" / "mascot" / "robot" / "walk.webp"
COLUMNS, ROWS = 4, 2
WIDTH = 240  # the drawn size tops out near 150 CSS px, so 240 covers a 1.6x screen
FRAME_MS = 90  # 8 frames, two steps: one step every 360 ms


def key_cell(cell: np.ndarray) -> np.ndarray:
    """RGBA of one cell: the green goes transparent and the green spill on the edges goes."""
    rgb = cell.astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    excess = g - np.maximum(r, b)
    alpha = np.clip(1 - (excess - 40) / 60, 0, 1)
    ceiling = np.maximum(r, b)
    rgb[..., 1] = np.where(g > ceiling, ceiling + (g - ceiling) * 0.15, g)
    alpha[:4, :] = alpha[-4:, :] = 0
    alpha[:, :4] = alpha[:, -4:] = 0
    return np.dstack([rgb, alpha * 255]).astype(np.uint8)


def main() -> None:
    sheet = np.asarray(Image.open(SHEET).convert("RGB"))
    height, width, _ = sheet.shape
    cw, ch = width // COLUMNS, height // ROWS
    frames = []
    for row in range(ROWS):
        for col in range(COLUMNS):
            rgba = key_cell(sheet[row * ch : (row + 1) * ch, col * cw : (col + 1) * cw])
            solid = rgba[..., 3] > 127
            ys, _ = np.where(solid)
            top, bottom = ys.min(), ys.max()
            head = solid[top : top + int((bottom - top) * 0.45)]
            head_x = np.where(head)[1].mean()
            frames.append((Image.fromarray(rgba, "RGBA"), bottom, head_x))

    feet = max(f[1] for f in frames)
    centre = int(np.mean([f[2] for f in frames]))
    placed = []
    for image, bottom, head_x in frames:
        canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        canvas.alpha_composite(image, (int(round(centre - head_x)), int(feet - bottom)))
        placed.append(canvas)

    box = placed[0].getbbox()
    for frame in placed[1:]:
        b = frame.getbbox()
        box = (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    size = (WIDTH, round((box[3] - box[1]) * WIDTH / (box[2] - box[0])))
    out = [f.crop(box).resize(size, Image.LANCZOS) for f in placed]
    out[0].save(
        OUT,
        save_all=True,
        append_images=out[1:],
        duration=FRAME_MS,
        loop=0,
        quality=82,
        method=6,
        lossless=False,
    )
    print(f"{OUT.relative_to(HERE.parent)}: {size[0]}x{size[1]}, {len(out)} frames, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
