# Static pages simplify (2026-12-06)

The owner's review of trajectonomics.com on 2026-12-06, the design reviews that followed, and the
decisions the four pull requests build to. The record of the decision is
[ADR 0046](../../adr/0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md).

- [`thai-copy.md`](thai-copy.md): the Thai copy review, the new strings (with English twins where the
  meaning changes) and the Thai glossary. It is the copy source for the OpenRetire, OpenJot and home
  pages. The decisions below overrule it where they differ.
- [`cut-map.md`](cut-map.md): every file, test, build check, e2e spec and ADR that the cuts touch, with
  line numbers as of `e354e4a5b`.

## What the owner asked for

1. The hero's animated ground disappears after some time.
2. The phone header is hard to use, and the logo is too small.
3. Less detail on every product page: no version or licence pill, no APK or Android 7.0 note, no
   download-from-GitHub steps, no OpenJot screenshots section.
4. OpenRetire's headline becomes retirement planning; no `traj` CLI on the page.
5. The Thai copy reads like a translation.
6. The hero fits one screen when a visitor lands, with a smaller demo they can see whole.

## Decisions

### D1. The hero ground (PR: hero ground)

The likely cause is numeric: the shader runs at `precision mediump float`, which phones run as 16-bit
floats (max 65504), and two uniforms grow without bound. The grain frame counter `f` is multiplied by
7.13 in the hash, which overflows 16 bits at about frame 9,189 (about 5 minutes at 30 fps), giving
`sin(inf)` = NaN and a black canvas painted over the CSS fallback. The time uniform `t` loses resolution
as it grows, so the flow stutters and freezes. A second, reproduced defect: WebGL context loss is not
handled, so after a GPU reset or a backgrounded tab the canvas stays blank and never recovers.

- The time terms reach the shader as three phases wrapped to [0, 2π) in JavaScript (float64): the
  shader's `t*.21`, `t*.17` and `t*.29` become `w.x`, `w.y` and `w.z` of a `uniform vec3 w`. Every use
  is inside `sin`/`cos` of a linear phase, so wrapping keeps the motion continuous.
- The grain frame reaches the shader bounded (`frame % 256`), and the hash is rewritten so every
  intermediate stays far below 65504.
- The shader asks for `highp` when `GL_FRAGMENT_PRECISION_HIGH` is defined, else `mediump`.
- The click age `k` is clamped in JavaScript (it only matters for 2.4 s).
- `webglcontextlost` calls `preventDefault()`, stops the loop and removes `data-ready` so the canvas
  fades back to the CSS ground; `webglcontextrestored` rebuilds the program and resumes.
- `data-ready` is written once, on the first good frame, not on every frame.
- The phase and frame maths live in a pure module with unit tests that run the clock for days of
  wall time and emulate 16-bit arithmetic for the hash.

### D2. The header (PR: header)

- The logo tile is 36 px at every width (this PR first drew 44 px below 640 px and 48 px from 640 px),
  and the mark inside it fills about 70 % of the tile (it is 60 % today). The bar stays 64 px tall.
- Below 768 px the bar shows the logo tile, the site's marker if it has one, the Language menu and a
  44×44 menu button. The nav links (and, on the Site, the GitHub link) move into a sheet that opens
  under the bar: full width, one 48 px row per link, text at least 16 px, the current page marked.
- The sheet is a native popover (`popover` and `popovertarget`), so it needs no script and gets Escape
  and light dismiss from the browser. From 768 px the same element renders inline as today's nav.
- The sideways-scrolling nav (the `max-width: 30rem` overflow rules) goes.
- The Language menu's accessible name says "Language" / "ภาษา", not the current language's name.

### D3. OpenRetire (PR: OpenRetire)

- Headline: thai-copy.md §2 **option B**: `วางแผนเกษียณ` / `ฟรี บนคอมพิวเตอร์`, and "Plan your
  retirement" / "free, on your desktop." It says retirement planning, as the owner asked, and it does
  not promise a check the visitor cannot run yet while the download is not live. Option A ("เงินพอ
  เกษียณไหม / เช็กได้ฟรี") is the candidate for launch day.
- Cut: the pill, the CLI button, the agents section (`AgentsCli`, `CopyPrompt`), the CLI feature, the
  CLI FAQ entry, the CLI wording in the subline, features, FAQ answers and description, and the
  footer's CLI, skills, install and releases links, its CLI fact and its release line. The facts strip
  keeps two facts. Do not add the "the app's screens are in English" fact: it is not verified.
- The hero: from 1024 px, copy on the left (left-aligned) and the live window on the right; below
  1024 px, stacked and centred. The window's height is what is left of the first screen under the
  copy, so the whole window is visible on landing at every width in ADR 0046.
- The `install` id moves to the closing section's download block.
- The home page's OpenRetire card drops "CLI" and "AI agents" (thai-copy.md §3c).
- The consent card's text and the shared strings follow thai-copy.md §3a.

### D4. OpenJot (PR: OpenJot)

- Cut: the pill, the APK note, the releases link, the how-to-install button and section
  (`OpenJotInstall`), the screenshots section (`OpenJotScreens`), and the FAQ's developer answers
  (signing fingerprint, Android 7.0 and 64-bit, installing over the old file). One plain FAQ answer
  on installing stays: tap download, open the file, allow the install if Android asks. It says no
  "APK", "GitHub", "Android 7.0", "64-bit" or "fingerprint".
- Overruling thai-copy.md: the download button stays as the primary action, labelled
  `ดาวน์โหลดแอป` / "Download the app"; the tester sign-up stays as the second button. The in-app
  browser notice stays, because a download from LINE's or Facebook's browser fails without it.
- The tester progress ("3 จาก 30 คน") moves out of the hero into the testers section.
- The phone demo shrinks so the whole phone is in the first screen at every width in ADR 0046; from
  1024 px it stays on the right of the copy.
- The page ends with the organisation footer, not OpenRetire's product footer.
- The `install` id moves to the closing section's download block.

## Findings kept for later

The reviews found more than the owner asked to change. These are not in the four pull requests:

- The cookie card covers the hero's buttons or demo on a phone; a slim bottom strip would not.
- The mascot appears up to six times on OpenRetire and OpenJot; one in the hero and one in the closing
  section would do.
- OpenRetire's demo is a grey box until it is tapped; a still picture of the finished plan would
  show the answer without a tap.
- The data site has its own type scale, an English-only first screen and controls before its first
  chart.
- The home hero has no picture of either product, and its OpenJot card shows an empty frame.
- `apps/blog`'s Thai tagline repeats "ซอฟต์แวร์จำลองการเงิน"; `th-platform.ts` and `th-sync.ts` have not
  had the glossary applied.
