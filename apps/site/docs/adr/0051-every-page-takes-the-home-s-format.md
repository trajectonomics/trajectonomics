---
status: accepted
---

# Every page takes the home's format

On 2026-12-08 the owner asked for every page to take the organisation home's format: the copy on the
left, the live app on the right, a quiet strip of trust facts under them, and sections that each open with
one eyebrow, one heading and one short lede. The home had that format (ADR 0045); OpenRetire, OpenJot,
Sync and Platform each had their own hero, with a grain-gradient ground (ADR 0044), a pill and a mascot
peeking over the window. OpenRetire and Sync also closed with a block that repeated the hero's action;
OpenJot had lost its closing block to [ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md).

## Decision

- **One hero, `PageHero`.** Every page's hero is the eyebrow, the headline with its accent, the lede, the
  actions and the page's picture. The copy is on the left and the picture on the right from 56.25 rem;
  below that they stack, the copy first. The hero is flat on the page's own surface: no ground, no pill
  and no mascot peek. The trust facts sit under it in `TrustStrip`.
- **Actions.** A hero has one primary action and at most one secondary text link with an arrow. The
  primary is a bevel link, or, for OpenRetire's desktop download, the bevel status that says it is coming
  soon. Sync's waitlist note sits under its actions as one muted line.
- **Sections.** Every section below the hero opens with the home's head: an eyebrow, one `h2`, and an
  optional one-line lede. Sections alternate between the page surface and the muted surface, as the home's do.
- **Closings are gone.** OpenRetire's and Sync's closing blocks (a mascot and a repeated action) are removed;
  OpenJot's went with [ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md). OpenRetire's and Sync's
  FAQs and Sync's pricing stay.
- **Anchors follow the content.** On OpenRetire `#install` names the hero's copy column, where the
  download status is. On OpenJot `#install` names the sign-up section's inner block, `#testers` names the
  sign-up, and `#demo` names the phone. `#demo` names OpenRetire's window too.
- **The OpenJot sign-up is a section.** It sits directly under the hero: its heading and eyebrow, the tester
  goal, the form with its thanks and error states, the apps the app reads, then the policy and the terms.
  The four feature titles are the hero's trust strip.
- **The contract.** At 360 × 780, 390 × 844, 768 × 1024, 1024 × 768, 1280 × 800 and 1440 × 900 the headline,
  the lede and the primary action of each page sit below the fixed header and inside the first screen, and no
  page scrolls sideways at 320 px or at those widths (`e2e/page-hero.e2e.ts`). The picture may pass the fold:
  [ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md)'s rule that the whole
  phone or window fits the first screen is dropped.
- **The Platform cards.** The three cards take three columns when their picture column is 36 rem wide, not at
  a viewport width, and one full-width card each below that. Its copy starts at the top of the hero's row,
  because the stacked cards are taller than the copy.

## Consequences

- The grain gradient, its shader, its scripts, its styles and its browser checks are removed. The hero
  draws no canvas and runs no WebGL. [ADR 0044](./0044-the-hero-ground-is-a-grain-gradient.md) is amended.
- The mascot no longer peeks over a window. It stays on the feature cards, the FAQ and the Not-found page.
- The closing blocks and their links are gone. The `#install` anchor moved with its content, and an inbound
  `/openretire/#install` link (from `apps/web`) still lands on the download status.
- The visual baselines of the pages this change moves are deleted. CI writes them again on the next browser
  run, as [`apps/site/AGENTS.md`](../../AGENTS.md) describes.
- This decision overrides the hero and closing parts of [ADR 0039](./0039-the-openjot-page-is-live-and-the-home-wins-the-hero.md),
  [ADR 0041](./0041-the-openjot-hero-is-two-columns-again-on-wide-screens.md),
  [ADR 0044](./0044-the-hero-ground-is-a-grain-gradient.md),
  [ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md) and
  [ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md). Each of those records the amendment.
