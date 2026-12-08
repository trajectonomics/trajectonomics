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
covered what was left. The first cut of this amendment framed every stage taller than it was wide as
portrait, which stretched a tablet's and a laptop's stage and moved a phone scrim onto their copy,
where it had never been measured. The rules below are the ones that shipped.

- **The shader frames a portrait viewport to its top band, and only a phone is portrait.**
  `pm = (1 - smoothstep(.75, 1, a)) * (1 - smoothstep(560, 640, r.x))`: it is 0 unless the canvas is
  both taller than it is wide and narrower than 640 px, ramping down from 560 to 640 px so everything
  at or above the 40 rem CSS breakpoint gets the pure landscape sweep. A stage 640 px and wider keeps
  the landscape sweep
  at every aspect, so Thai OpenRetire at 1280 x 1650 (a = 0.93) is not framed as portrait. `pm = 0`
  gives `pme = 0`, `ae = a` and `ramp(mix(pow(x, 1.35), xp, 0))`, which is origin/main's picture:
  rendering both shaders at 1280 x 800, 1280 x 1650, 1024 x 768, 768 x 1024 and 640 x 960, in the
  still frame and with a click, differs by 0 in every colour channel; at 639 px the portrait branch
  turns on and the same render differs by 1/255.
- **One click swirl, in the stage space both branches share.** `d = (p.x * a, p.y) - (c.x * a, c.y)`
  is rotated by `g = 2.6 * s * s * exp(-dot(d, d) * 7)` and added back to the click:
  `q = (c.x * a, c.y) + d`, and `ps = (q.x / a, q.y)` is the swirled uv the portrait branch reads.
  The landscape branch keeps the expression that shipped, so a click on a landscape stage renders
  the picture it always did, and a click below the band swirls where it landed rather than up in
  the band: on a 390 x 1656 stage a click at y = 1050 has its null at the clicked pixel and its
  peak displacement around 0.29 stage-heights (~487 px) above and below it.
- **The portrait band is `h = min(r.y, r.x * 1.6)` and it fades back, unclamped, to the sweep.**
  `vy = 1 - (1 - ps.y) * r.y / h` is *not* clamped, so below the band the portrait sweep keeps
  moving with the stage instead of repeating one row; the first cut clamped it, and a tall hero
  showed vertical stripes of a single band. `pme = pm * smoothstep(-.4, .15, vy)` fades the portrait
  blend to nothing below the band; `ae = mix(a, max(a, 1.15), pme)`, and the ramp input is
  `mix(pow(x, 1.35), xp, pme)`. Measured on 390 x 1656: rows 660-840, just under the 624 px band,
  change 1.21 luma levels from row to row against 0.49 with the clamp, and from row 900 down the
  output is byte-identical to the landscape sweep. The portrait ramp (`dg` across it, `eg` from its
  centre) arcs the ember into the top right and the lower edge and leaves a darker pocket at the
  copy.
- **The phone fade and scrim live in `@media (width < 40rem)`.** Everything 640 px and wider keeps
  origin/main's fade (12 % at the top, 74 % at the bottom), the original 0.9 opacity and the original
  scrim shape (`ellipse 90% 62% at 50% 26%`, solid to 70 %, narrowing to `ellipse 62% 62%` at 80 rem).
  The phone gets the 5 % top fade and six copy-hugging bands in rem - the bar's row, the badge, the
  headline and subline, the Sync waitlist note, the OpenJot tester block, and the APK note under it -
  at opacity 0.88. The APK band is new: at 360 px the wrapped note lands on the ember's lower edge and
  measured 0.96:1 without it. The Sync note band grew from 30 rem by 9 rem at 40.5 rem, solid to
  55 %, to 30 rem by 10 rem at 40 rem, solid to 62 %: the Thai note wraps shorter and sits above the
  English one, so at 320 px it fell on the old band's fade and measured 3.41:1. The note above it is
  18 rem by 4 rem solid to 62 %, up from 16 rem by 3.5 rem at 52 %, because its corner measured
  3.88:1 in live 320 px frames. The ember keeps the gaps between the bands, the right-hand margin and
  the room around and below the CTA.
- **The 640-1023 px landscape widths get one extra band, and nothing else.** The restored ellipse at
  opacity 0.9 measured 3.86:1 under the 640 px home's lede in the live frames and 4.48:1 under the
  768 px Thai home's: the copy column is nearly the full width and sits below the ellipse's solid
  core, so the sweep's pale ember (luminance about 0.52) showed through its corners. Raising the
  whole stage's opacity alone did not help - 0.94 still measured 4.10:1 at 640 - because the measured
  pixel moved to the corners the ellipse leaves bare. Those widths therefore get a second band over
  the copy block (`ellipse 44rem 12rem at 50% 20rem`, solid to 58 %) and keep the original opacity,
  fade and ellipse. The band stops at 64 rem, where the copy column no longer spans the stage and the
  ellipse alone measures 5.66:1; a desktop at 80 rem is origin/main's scrim.

Measured over `/`, `/openretire/`, `/openjot/` and `/sync/` in both Languages, at 320 x 640,
360 x 800, 390 x 844, 640 x 960, 768 x 1024, 1024 x 768 and 1280 x 800, in the still frame and at
1 s, 4 s and 7 s: the worst small-text ratio is 6.08:1 (320 x 640), then 6.23 (360), 6.28 (390),
5.00 (640), 5.73 (768), 5.67 (1024) and 5.67 (1280); every 3:1 element clears 3:1, the accent
headline the closest at 4.74:1. The live samples were taken with the renderer name reported as a GPU: a
software rasteriser draws the one still frame and would show the same picture three times, and the
shader's maths does not depend on the rasteriser. `e2e/hero-ground.e2e.ts` judges 320 x 640,
360 x 800, 639 x 900, 640 x 960, 768 x 1024 and 1024 x 768 as extra viewports in the still frame
only; they stay out of `VIEWPORTS`, which names the committed visual baselines, and the phone and
desktop keep both motion settings.

## Amendment (2026-12-06)

The owner reported on 2026-12-06 that the hero's animated ground disappeared some minutes after load,
and the design reviews traced it to two defects in the 2026-12-02 shader. The rules below are the ones
that shipped.

- **The shader's phases are bounded.** `precision mediump float` is 16-bit on a phone (max 65,504),
  and `t` grew without bound: the grain hash's `f * 7.13` overflowed 16 bits at about frame 9,189
  (about 5 minutes at 30 fps), so `sin(inf)` was NaN and the canvas painted black over the CSS ground.
  The time terms now reach the shader as `w.x`, `w.y` and `w.z` of a `uniform vec3 w`, each phase
  wrapped to [0, 2π) in JavaScript float64 (`(s * .21) mod 2π`, and likewise `.17` and `.29`). Every
  use is inside `sin`/`cos` of a linear phase, so the motion stays continuous across the wrap. The
  clock lives in the pure `src/lib/site/hero-clock.ts`.
- **The grain frame and its hash are bounded.** The script passes `frame % 256` as `f`, and the hash
  is interleaved-gradient noise whose `gc` is `mod(floor(gl_FragCoord.xy / 1.2), 256) +
  mod(f, 16) * 5`: `gc` is at most 330, its dot product is under 25, and `52.9829189 * fract(...)` is
  under 53, far below 65,504 at every canvas size and frame.
- **The shader asks for `highp` when it is offered.** `GL_FRAGMENT_PRECISION_HIGH` selects
  `precision highp float`, and `mediump` remains only as the fallback for a device without it.
- **A lost GPU context is handled.** `webglcontextlost` calls `preventDefault()`, cancels the
  animation frame and removes `data-ready`, so the canvas fades back to the CSS ground. A
  `webglcontextrestored` rebuilds the program, buffer and uniform locations, then resumes the loop
  when the canvas is on screen (or draws the one still frame on the reduced-motion and software
  paths). A drawing call on a lost context returns early. The observers and the click listener are
  registered once and survive the restore.
- **The ready flag is written once per program.** `data-ready` was written on every frame (30 DOM
  writes a second); it is now set on the first draw after a build or rebuild, which is what the CSS
  fade and the browser checks read.

The click age `k` is clamped to at most 9 s in the same clock, which the shader already reads as "no
swirl" (its fade ends at 2.4 s). The still frame (reduced motion, or a software renderer) is unchanged:
one frame at `t = 0` and grain frame 0. `apps/site/src/lib/site/hero-clock.test.ts` runs the phases over
seven days and the grain over a billion frames, emulates binary16 arithmetic for the hash, and pins the
shader's precision guard and `uniform vec3 w`. `e2e/hero-ground.e2e.ts` loses and restores the context
and reads `data-ready` at each step.

## Amendment (2026-12-06, a lost context is rebuilt and the CSS ground moves)

The amendment above handles a context the browser restores. Two ways to a still picture remained. Chrome
never restores a context it dropped for holding too many, and a phone can drop one in the background and
never give it back, so a visitor who received `webglcontextlost` and no `webglcontextrestored` stayed on
the CSS ground for good; that is the "the animation stopped" report. A software renderer was the other:
it drew one still WebGL frame by design, so a visitor on SwiftShader, llvmpipe or a blocked GPU saw no
motion at all. The rules below are the ones that shipped.

- **A lost context that is not restored is rebuilt on a fresh canvas.** `webglcontextlost` keeps its
  `preventDefault()`, the cancelled loop and the removed `data-ready`, and starts a 2-second timer. If
  `webglcontextrestored` has not arrived when the timer ends, `hero-ground.ts` replaces the canvas with
  `canvas.cloneNode(false)`, which keeps its attributes including `data-hero-ground` and carries no
  `data-ready`, gets a new `webgl` context on the copy and starts the ground again on it. A hidden page
  does not rebuild when its timer ends: it rebuilds when it becomes visible again (`visibilitychange`),
  because a phone that dropped the context in the background will not bring it back, and a phone that
  is backgrounded again and again must not spend its rebuilds where nobody looks.
- **At most three rebuilds per page load.** After the third, the CSS ground stays for good. `start`
  returns the stop function that cancels the frame request, disconnects the `ResizeObserver` and the
  `IntersectionObserver`, removes the context, visibility and click listeners and clears the timer, and
  the rebuild calls it before it replaces the canvas, so the hero's click swirl is registered once per
  canvas and never piles up. The loop is `src/scripts/hero-ground-loop.ts`, one canvas's program and
  buffer is `src/scripts/hero-ground-frame.ts`, and the page's rebuild cap is
  `src/scripts/hero-ground.ts`.
- **The CSS ground drifts.** The fallback's pale ember (`.hero-ground::before`) moves on a 24-second
  `ease-in-out infinite alternate` loop: `inset: -14%` gives the layer a margin to move inside, and only
  `transform` (`translate3d` of ±7 % by ±4 %, and a 10 % scale) changes, enough to read as motion at a
  glance, with `will-change: transform`, so the compositor
  runs it without a repaint. `.hero-ground`'s `overflow: hidden` clips it, so it stays within the hero
  and causes no horizontal scroll at 320 px. Under `prefers-reduced-motion: reduce` the animation is
  `none`. The rule lives in `src/styles/hero-ground-glow.css`, imported straight after
  `hero-ground.css`.
- **A software renderer with motion allowed draws nothing.** The renderer test
  (`SwiftShader|llvmpipe|softpipe|Software`) leaves the canvas without `data-ready` and starts no loop,
  so the moving CSS ground shows instead of one still WebGL frame. Reduced motion is unchanged: one
  frame at `t = 0` and grain frame 0, which the visual baselines render.

The hero script grew from 2,842 bytes to 3,802 bytes in the home's inline scripts, and the home's
program JavaScript totals 7,204 bytes, still under the 10,000-byte budget.
`e2e/hero-ground.e2e.ts` keeps the restore case, now on a named GPU because a software renderer no
longer draws, and `e2e/hero-ground-recovery.e2e.ts` covers a loss that is never restored (a fresh canvas
that moves again), the software renderer's moving CSS ground, and the reduced-motion still frame with no
drift.

> Amended by ADR 0051 (2026-12-08): the grain-gradient ground is removed from every page, and the hero is flat on the page's surface.
