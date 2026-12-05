# Brand source

Owner-supplied Trajectonomics brand art, the source for this brand's logo, wordmark and Favicon Set, which `packages/brand`'s build writes to `dist/brands/trajectonomics/` (ticket #44). Agents must not redraw or invent brand art; take it from here.

- `svg/`: the source files. Every SVG has a `viewBox` and outlined paths (no live text). `mark.svg`, `wordmark.svg` and `lockup.svg` use `currentColor`; the `-on-light` files are black and the `-on-dark` files are white. `mark-tile.svg` is the mark on its filled tile and `favicon.svg` is the favicon drawing on the same tile: both carry their own `prefers-color-scheme` rule, which swaps the tile and the mark between schemes.
- `avatars/`: the 16 avatar layers, an agent-drawn interim set the owner asked for in #1092, which an illustrator redraws. AGPL-3.0-only. Its [README](avatars/README.md) is the drawing contract.
- `webp/`: lossless raster copies of the same art, for places that cannot use SVG.
- `NOTICE`: the licence for these files (all rights reserved). It is not AGPL-3.0-only, unlike the rest of the repository.
- `INTER-OFL-1.1.txt`: the licence of the typeface the wordmark was outlined from.

Provenance: the mark, the arrow-T, was drawn from parameters, not traced, and the owner approved it on 2026-12-05. The wordmark is "Trajectonomics" in Inter SemiBold, outlined, generated at the owner's request on 2026-11-12 and approved by the owner.

The favicon files (`favicon.svg`, `favicon-on-light.svg`, `favicon-on-dark.svg`) carry a separate small-size drawing of the mark: larger in the tile, the bar as heavy as the stem, the stem's edges and the bar's top on whole pixels at 16 px, and the foot on whole pixels at 32 px.

The two tiled files (`mark-tile.svg`, `favicon.svg`) were composed at the owner's direction in `design-system#76`, against the
twenty.com header reference the issue names. They keep the tile as one full-bleed `rect` with a corner radius of 6/40 of the
canvas; the two fills are the built-in Themes' `color.primary` and `color.primary.foreground` values. The owner approved the
composition on 2026-11-15.
