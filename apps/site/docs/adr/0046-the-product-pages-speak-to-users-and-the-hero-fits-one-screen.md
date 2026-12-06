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
