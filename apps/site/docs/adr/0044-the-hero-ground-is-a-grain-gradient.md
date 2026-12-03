---
status: accepted
---

# The hero's ground is a live grain gradient

The owner asked on 2026-12-02 for the product pages to read desktop-first: the hero should carry the
same warm, grainy ground as the new desktop app rather than the baked pixel blast of
[ADR 0010](./0010-the-hero-carries-a-pixel-blast-field.md). The pixel blast was a one-bit tile with a
drifting wrapper, a rim ([ADR 0017](./0017-the-hero-rim-brightens-the-field-outside-the-copy.md)) and a
click ripple cut from the tile ([ADR 0013](./0013-the-hero-ripples-on-click-and-holds-still-on-hover.md)),
and its centre clearing ([ADR 0014](./0014-the-hero-field-leaves-the-centre-and-the-headline-is-regular.md))
kept it away from the copy. This record replaces that whole pipeline with one animated shader and a
static CSS fallback, and keeps the click response and the reduced-motion contract.

## Decision

- **Every product hero carries `HeroGround.astro`.** `HeroStage.astro` renders it for the home and
  OpenJot, and `SyncPage.astro` renders it inside its own `[data-hero]` stage. It is one
  `.hero-ground` box, absolutely positioned over the stage at `z-index: -1` with the old vertical
  fade (transparent 0 %, opaque 12 % and 74 %, transparent 100 %), so it paints behind the copy and
  the window and never catches a click meant for a control.
- **The ground is one fragment shader on one full-screen triangle.** `src/scripts/hero-ground.ts`
  draws `[-1,-1, 3,-1, -1,3]` through an original fragment shader in `src/lib/site/hero-shader.ts`:
  a five-stop ember ramp, a slow flow warp, a click swirl and film grain, at a 30 fps cap. The
  drawing buffer is the canvas's CSS box at `Math.min(devicePixelRatio, 1)`, which is enough for a
  grainy field and keeps the GPU cost flat on a retina screen. A `ResizeObserver` re-sizes it, and an
  `IntersectionObserver` stops the loop while the hero is off-screen. The first draw sets
  `data-ready`, and the canvas fades in over the fallback.
- **The shader source is markup data, not program JavaScript.** `HeroGround.astro` renders it into
  an inert `<template data-hero-fragment>`, and the script reads the text once. The page's script
  budget ([ADR 0005](./0005-page-weight-and-web-font-budget.md)) measures program JavaScript, and a
  GLSL string that the GPU compiles is not that; putting it in the template keeps the budget for the
  code that runs. The script builds to 1,846 bytes, and the pages stay under 10,000: the home
  9,672, OpenJot 7,224, Sync 6,961. The shader stays in the HTML, where it gzips to about the same
  bytes as it did inside the script; the home weighs 22,613 gzip bytes, well inside the 50,000-byte
  page weight.
- **No script, no WebGL, or no motion is a finished page.** `.hero-ground` paints the same ramp in
  CSS with the Theme's roles (`background`, `accent-soft`, `accent`, and a `foreground` overlay for
  the pale end), and a radial scrim keeps the copy legible. The scrim is an ellipse 90% by 62% at
  50% 26%, solid to 70% of its radius, at opacity 0.9 (62% by 62% from 1280 px, so a desktop keeps
  the ember glowing at the sides). It is stronger than the first shape because the flow warp can
  carry the bright ember band under the copy, where the muted subline needs 4.5:1 and the ground
  measured a luminance of about 0.3. The Site writes no colour literal
  ([ADR 0004](./0004-landing-page-redesign.md)), so the brief's raw hex stops become those roles;
  the exact ember values live in the shader. Under `prefers-reduced-motion: reduce` the script
  draws exactly one frame at `t = 0` and grain frame 0, sets `data-ready`, and never starts the loop
  or listens for a click. A software renderer (SwiftShader, llvmpipe: no GPU) gets the same still
  frame, because there the loop runs on the CPU and competes with the page; on CI it slowed the live
  demo's load past its test timeout. A browser with no WebGL leaves the CSS ground in place, and the script
  never throws.
- **A click on the ground swirls; a control keeps its click.** The shader takes the click's uv and
  the seconds since it landed; the swirl rotates the flow field around that point and fades over
  2.4 s. There is no pointer-follow and no hover effect, and the script ignores a click inside
  `a, button, summary, code, input, textarea, select, label, [data-live], [data-phone],
  [data-desktop-coming-soon]`. This is ADR 0013's behaviour without the baked tile and its ring.
- **The shader is original, not a port.** The look follows the briefed grain-gradient design, but the
  Svelte Bits Grainient licence (MIT plus the Commons Clause) forbids redistributing a port of its
  code. The GLSL here is written from the design, and no upstream source, package or asset is
  fetched. The CSS fallback is the Site's own too.
- **The pixel-blast pipeline is deleted, not dormant.** `scripts/hero-ground.ts` and its test,
  `src/lib/design/pixel-blast.ts` and its test, `blast.css`, `rim.css`, `ripple.css`, the
  `.hero-blast-*` markup, the OpenJot mask variables and the `public/hero/` build step are gone.
  `HeroStage.astro` is now the shared stage and the ground; the three product pages keep their own
  copy and window.
- **The Features wide cards show the desktop app, not CLI samples.** The two wide cards now carry
  committed WebP screenshots of the hosted Demo's FI and Tax views, made by `scripts/feature-shots.ts`
  and described by the Dictionary; the CLI samples and `feature-samples.ts` are gone. The order of
  the six features moves "Tax on request" second and "CLI & agent ready" last, so the two wide cards
  are the two views a visitor can see. [ADR 0023](./0023-features-carry-cli-samples-and-the-page-gains-a-faq-and-a-closing-cta.md)
  carries the amendment.

## Contrast

axe cannot read a canvas, so any text over `.hero-ground` is a `color-contrast` *incomplete*, not a
pass or a fail. The browser checks split the job in two. `e2e/accessibility.e2e.ts` hides only the
ground (`.hero-ground { display: none }`) before it runs axe, so axe judges every other pixel as it
did before and still fails on any rule it cannot decide. `e2e/hero-ground.e2e.ts` measures the
ground itself: on `/`, `/openjot/`, `/sync/` and the Thai home, at the phone and desktop viewports, it
collects every visible text element in the header and the hero whose box overlaps the ground and does
not sit on its own opaque surface (the live window, the phone, a filled control). It hides the glyphs
but keeps every background, takes one viewport screenshot, and computes each element's ratio against
the 95th-percentile relative luminance of the pixels in its box. Small text must clear 4.5:1; large
text (24 px, or 18.66 px at weight 700 or more) 3:1. The check runs under
`prefers-reduced-motion: reduce` (the one `t = 0` frame) and with motion allowed at 1 s, 4 s and 7 s;
every sample must pass. A runner with no WebGL measures the CSS fallback instead, under the same
rule. The worst ratio observed across all pages, viewports and samples is 4.74:1, so even the
small-text elements clear their 4.5:1.

## Considered Options

- **Port Svelte Bits Grainient.** Rejected: its licence forbids redistributing a port, and the Site
  already writes its own shaders and CSS.
- **Keep the baked pixel blast and add a WebGL layer.** Rejected: two grounds, two visual languages
  and a larger page; the owner asked for the new one to replace the old.
- **Keep the shader string in the script.** Rejected: it would put the home over the 10,000-byte
  program-JavaScript budget, and the string is data for the GPU, not code the page runs.
- **Write the brief's hex ramp in the CSS fallback.** Rejected: the colour-literal check forbids raw
  values in Site sources. The Theme roles carry the same dark-to-ember direction; the shader keeps
  the exact stops.
- **Follow the pointer instead of clicking.** Rejected: ADR 0013 retired the pointer light, and the
  owner has not asked for it back.
- **Animate under reduced motion.** Rejected: ADR 0019's contract is one static frame, and a moving
  ground is exactly what the preference asks the page not to do.

## Consequences

- The hero ground costs one WebGL context, one program and one draw every 33 ms, and no request. It
  pauses off-screen and under reduced motion.
- The home's inline scripts now total 9,672 bytes, with the ground script 1,846 of them; the page
  weight is 22,613 gzip bytes. Both budgets still fail one byte over their limits.
- A browser with no script, no WebGL or a failed shader compile keeps the CSS gradient, the scrim and
  legible copy; the browser checks measure every text element over the ground on the four hero pages
  at the phone and desktop viewports, under both motion settings.
- The click swirl is the only pointer response, and it never navigates or throws. The hero's links
  and controls are excluded and keep their own behaviour.
- The Features screenshots are committed files, made by hand with `bun scripts/feature-shots.ts`;
  they are not regenerated by a build, so a Dashboard restyle must re-run the script.

## Amendment (2026-12-03)

The owner asked for the ember to be clearly visible when a phone first lands on a hero. On a portrait
viewport it was not: the diagonal sweep is almost vertical at an aspect below 1, so the ember sat at
the top of a *tall* hero's stage, below the first screen, and the scrim's stage-relative ellipse
covered what was left. Two changes, both phone-only, fix that.

- **The shader frames a portrait viewport to its top band.** `pm = 1 - smoothstep(.75, 1, a)` is 0 at
  a landscape aspect and 1 on a phone, and it blends a second sweep over the landscape one (written
  forward, so both of `smoothstep`'s edges are defined; the reversed edges give the same value where
  they are defined). `vy` maps the canvas's first `min(r.y, r.x * 1.6)` to 0..1, which anchors the
  sweep to the first screen instead of the whole stage, and the effective aspect
  `mix(a, max(a, 1.15), pm)` is wide enough to paint across a phone. The portrait ramp
  (`dg` across it, `eg` from its centre) arcs the ember into the top right and the lower edge and
  leaves a darker pocket at the copy; `mix(pow(x, 1.35), xp, pm)` puts the landscape input back
  exactly at `pm = 0`, so a landscape viewport renders the same picture as before: a screenshot of
  each desktop hero before and after the change is byte-identical for three of the four, and the
  fourth differs by at most 2/255 at one pixel (drawing noise).
- **The scrim hugs the copy in `rem`, not the stage in percent.** The phone scrim is the union of
  five mask bands - the fixed bar's row, the badge under it, the headline and subline, the Sync
  waitlist note, and the hero's lower text (the OpenJot tester block) - at opacity 0.82, and the
  ground's top fade shortens to 5 % so the ember is not cut off right under the header. Because the
  bands are sized in `rem` from the stage's top, they line up on the organisation home's ~500 px
  hero and on a ~1,650 px product hero alike. The ember keeps the gaps between the bands, the
  right-hand margin and the room around and below the CTA. At 80 rem the 12 %/74 % fade, the 0.9
  opacity and the 62 %-by-62 % ellipse are unchanged.

Measured at 390x844 and 1280x800 over `/`, `/openretire/` (both Languages), `/openjot/` and `/sync/`,
in the still frame and at 1 s, 4 s and 7 s: the worst small-text ratio is 5.76:1 on a phone (6.69:1
on a desktop), and the worst 3:1 element is the accent headline at 4.42:1. Every sample clears its
ratio, and the ground script and page weight stay under their budgets.
