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
> Amended 2026-12-08 ([ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)): OpenJot's FAQ and closing block are gone; the page is one hero and one strip, and `#install` sits on the hero's copy column.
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

## Amendment (2026-12-07): the tester sign-up is in the OpenJot hero

On 2026-12-07 the owner asked for the tester sign-up inside the OpenJot hero, not as a separate section
below it. The page exists only to recruit Google Play closed-test testers, so the form, its goal
counter, the thank-you and error messages, the privacy note and the three steps now sit in the hero's
copy column and under it. There is no separate testers section and no button in the hero
([ADR 0040](./0040-the-openjot-tester-form-posts-to-the-worker.md), amended the same day).

- **The copy column holds the sign-up.** It runs: the headline, the lede, then the eyebrow, the heading,
  the lede, the goal counter, the `:target` messages and the form, then the privacy note. Its wrapper is
  `#testers`, so `/openjot/#testers` and the closing block's button still land on it. Below 64 rem it is
  centred; from 64 rem it is left-aligned beside the copy.
- **The three steps run in a row under both columns**, after the phone.
- **The first-screen rule changes.** Below 64 rem at 360 × 740, 375 × 667, 360 × 780 and 390 × 844 the
  headline, the lede, the sign-up heading, the goal bar and the submit button are inside the first
  screen, and the form follows the goal. The phone follows the form, so it may sit below the fold: the 2026-12-06
  rule that the first screen shows the phone's top and its facade button no longer applies. From 64 rem
  at 1024 × 768, 1280 × 800 and 1440 × 900 the copy column down to the submit button and the whole phone
  are inside the first screen. The phone starts 2.5 rem below the grid's top, so a taller copy column (Thai, with
  its two-line headline) cannot push the phone below the fold.
- The 2026-12-06 width of the frame (`min(80vw, 20rem)` below 64 rem) and its height formula from 64 rem
  stay. The sign-up's spacing and type are tightened, not the headline.

The browser checks judge this contract in `e2e/openjot-hero-fit.e2e.ts`, and the copy's contrast over
the ground in `e2e/hero-ground.e2e.ts`.

## Amendment (2026-12-08): less text, a smaller desktop phone

On 2026-12-08 the desktop phone became `clamp(15rem, calc((100svh - 14rem) * 390 / 844), 18rem)`, and the
three steps row, the sign-up lede, the feature card copy and the closing lede were cut because the page
carried too much text (owner, 2026-12-08).
The hero's grid stays 72 rem wide, so its headline still lines up with the sections below. From 64 rem the Demo draws the app at a real phone's 390 px width and scales it down to the frame, so the smaller frame does not squeeze the app's layout. Below 64 rem the phone keeps `min(80vw, 20rem)` and the app runs 1:1, because the 2026-12-06 amendment's "readable first" still holds on phones; the home's hero keeps its own scale.

> Amended by ADR 0051 (2026-12-08): every page takes the home's hero, and the closing blocks on OpenRetire and Sync are gone (OpenJot's went with ADR 0049). The whole phone or window no longer has to fit the first screen: the headline, the lede and the primary action do, and the picture may pass the fold.
>
> Amended 2026-12-08 ([ADR 0052](./0052-every-page-ends-with-the-organisation-footer.md)): every page ends with the organisation footer. The product footer's facts and disclaimer go, and OpenRetire's disclaimer stays as one line after its FAQ.
