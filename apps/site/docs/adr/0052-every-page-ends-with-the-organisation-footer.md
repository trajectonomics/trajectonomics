---
status: accepted
---

# Every page ends with the organisation footer

On 2026-12-08 the owner asked for every Site page to take the organisation home's format, its footer
included. [ADR 0051](./0051-every-page-takes-the-home-s-format.md) gave every page the home's hero and
section heads, but the footers still differed. The home, OpenJot and Platform ended with the organisation
footer ([ADR 0045](./0045-the-home-states-the-goal-and-openretire-gets-its-own-page.md),
[ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md)). OpenRetire, Sync and
the Not-found page ended with the product footer: its own link columns, a strip of two plain facts about
setup ([ADR 0019](./0019-the-site-states-the-three-setup-limits-in-its-footer.md)) and the disclaimer. A
`footer` prop chose between them, so one header and one hero sat on top of two different endings.

## Decision

- **One footer, the organisation's.** `Footer.astro` has one variant: the organisation's three columns, the
  products, the source and the pages the organisation publishes, with the cookie reset line under them.
  Every page takes it. The `footer` prop on `Layout` and its `FooterVariant` type go, and so do the product
  columns, the `Facts` component and the Dictionary keys that only the product footer read.
- **OpenRetire keeps its disclaimer, as one line.** After its FAQ and before the footer, OpenRetire's page
  states the disclaimer once, as a small muted paragraph in a section with no heading and no eyebrow. No
  other page states it: not the homes, Sync, OpenJot, Platform or the Not-found page.
- **The built-file checks follow.** The organisation footer check judges every language page and the
  Not-found page. The page-text check requires each OpenRetire page to state the disclaimer exactly once,
  and fails any other page that states it. The checks still refuse a facts strip or a release line in any
  footer ([ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md)).

## Consequences

- The two footer facts leave the page, and the words they stated stay where a visitor reads them. The hero's
  download status says "Download coming soon", and the FAQ's "When can I download the app?" answers "Soon."
  The FAQ's "Why Thai baht only?" says the first releases model Thailand, in Thai baht. The English and Thai
  Dictionaries both carry these words. No built-file check requires them any more: `hero.test.ts` pins the
  hero's download status, and the FAQ's answer is the Dictionary's. This replaces the three setup facts
  [ADR 0019](./0019-the-site-states-the-three-setup-limits-in-its-footer.md) asked the footer to state.
- The product footer's "Report a bug" link moves into the organisation footer's Open source column, beside
  the repository, the organisation and the licence, so every page keeps a way to report a bug.
- The Not-found page ends with the organisation footer, so a miss lists the products and the pages too.
- The disclaimer's words do not change. No footer states it: the OpenRetire page states it once, after its
  FAQ, and the built-file check `DISCLAIMER_NOT_RENDERED` / `DISCLAIMER_ON_OTHER_PAGE` holds every other page,
  the Not-found page included, to none.
- This decision amends [ADR 0004](./0004-landing-page-redesign.md),
  [ADR 0019](./0019-the-site-prints-the-release-from-a-committed-snapshot.md),
  [ADR 0019](./0019-the-site-states-the-three-setup-limits-in-its-footer.md),
  [ADR 0023](./0023-features-carry-cli-samples-and-the-page-gains-a-faq-and-a-closing-cta.md),
  [ADR 0027](./0027-a-phone-always-has-the-mascot-on-screen.md),
  [ADR 0032](./0032-the-site-serves-openjot-at-openjot.md),
  [ADR 0045](./0045-the-home-states-the-goal-and-openretire-gets-its-own-page.md) and
  [ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md). Each of those records
  the amendment.
