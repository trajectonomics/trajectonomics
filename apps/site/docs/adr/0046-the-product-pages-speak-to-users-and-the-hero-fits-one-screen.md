---
status: accepted
---

# The product pages speak to users, and the hero fits one screen

On 2026-12-06 the owner reviewed the OpenRetire, OpenJot and home pages on a phone and asked for them
to be simpler. Five design reviews (layout, mobile header, Thai copy, content cuts, and the hero ground)
backed the request; their notes are in
[`docs/design/2026-12-static-pages-simplify/`](../design/2026-12-static-pages-simplify/README.md).

The pages were written for developers as much as for the people who would use the apps. OpenRetire's
hero carried a version and licence pill, a `traj` CLI button, a subline about the CLI and AI skills,
and an agents section. OpenJot's hero carried a "free · open source · Android" pill, an APK and
Android 7.0 note, a releases link and a how-to-install button, and the page had an install-from-GitHub
section and a screenshots section. OpenRetire's headline, "ซอฟต์แวร์จำลองการเงิน สำหรับเดสก์ท็อป"
(financial simulation software for your desktop), did not say what the app is for. On a 360 px phone
neither hero fitted the first screen, and the demo under it started below the fold.

## Decision

- **A product page speaks to the person who will use the app.** It shows no version number, licence
  badge, file format, minimum OS version, signing detail or GitHub download instructions. Those stay in
  the docs, the release notes and the repository. The footer keeps the licence and the source link.
- **OpenRetire is the desktop retirement planner.** Its page does not mention the `traj` CLI or AI
  skills: the CLI button, the agents section, the CLI feature, the CLI FAQ entries and the footer's CLI
  links go. The headline says retirement planning (`วางแผนเกษียณ` / "Plan your retirement").
> Amended 2026-12-07 ([ADR 0040](./0040-the-openjot-tester-form-posts-to-the-worker.md)): the OpenJot page has no
> download; its one action, in the hero and the closing block, is the tester sign-up.

- **OpenJot keeps one download button and the tester sign-up.** The APK note, releases link, install
  section and screenshots section go. The FAQ keeps one plain-language answer on installing.
- **The hero fits one screen with its demo.** At 360×780, 390×844, 768×1024, 1280×800 and 1440×900 the
  headline, the subline, the hero's buttons and the whole demo (OpenRetire's app window, OpenJot's
  phone) are inside the first screen. From 1024 px the copy sits on the left and the demo on the right;
  below that they stack, and the demo shrinks to the room left under the copy.
- **Inbound `#install` links still land.** The `install` anchor moves to each page's closing download
  block, so the hosted demo's "Start a plan", blog posts and the old OpenJot page keep working.
- **One Thai term per idea.** The glossary in
  [`thai-copy.md`](../design/2026-12-static-pages-simplify/thai-copy.md) §4 is the reference for the
  Site's Thai copy.

## Consequences

- ADRs that required the removed parts are amended, each with a line pointing here: 0015 (install
  window prompt), 0019 (the release snapshot printed on the page, and the three setup limits in the
  footer), 0023, 0032, 0038, 0039, 0041 and 0045 where they name the removed sections, and 0011 for the
  copy event that no longer fires.
- The build checks that pinned the removed content (install window, copy control, CLI page links,
  release version on product pages, three facts) change with it.
- The `llms.txt` files follow the page: they keep a link to the docs, where the CLI is documented.

## Amendment (2026-12-06): the OpenJot demo is readable first, whole second

On 2026-12-06 the owner found the OpenJot page's demo unreadable: at 360 × 780 the phone was 168 px
wide, so the app's text was about 6 px, and on a desktop the frame was capped at 17 rem (272 px) even
at 1440 × 900. The owner decided the same day: **readable first, whole second, on phones.**

- **Below 64 rem the frame is `min(80vw, 20rem)` wide.** At 360 px that is 288 px, and at 390 px 312 px.
  The whole phone no longer has to fit the first screen. The first screen shows the header, the
  headline, the lede, both actions, the mascot peeking over the frame, and the top of the phone with the
  whole "Try the app" facade button. The button sits in the frame's upper part (a padding of 40 % of
  the frame's width), not its middle, so it stays in view on a 375 × 667 phone. The hint and the
  full-screen link stay under the phone, below the fold. There is no horizontal scroll at 320 px.
- **From 64 rem the whole phone fits the first screen and grows with the viewport's height up to
  24 rem:** `clamp(17rem, calc((100svh - 9rem) * 390 / 844), 24rem)`. The frame's top sits at or below
  the header's bottom plus the mascot's peek, and the frame's bottom is at most the viewport height
  minus 16 px. The frame is at least 296 px wide at 1280 × 800, at least 336 px at 1440 × 900, and whole
  at 1024 × 768. Below about 704 px of height the 17 rem floor wins: the phone stays readable, its
  bottom may pass the fold, and its centred button stays in view. The hint and the link may fall below the fold, because the facade's "Try the app"
  button is on the phone and is always seen. The copy column keeps its layout.
- **The loaded app fills the frame.** The frame's width drives the iframe, so at the new sizes the app
  keeps no scrollbars of its own and clips no bottom bar. `e2e/openjot-demo-loaded.e2e.ts` loads
  it at 390 × 844 and checks.

The browser checks judge this contract in `e2e/openjot-hero-fit.e2e.ts`.
