---
status: accepted
---

> Amended on 2026-12-09: the line under the strip also links the blog's OpenJot guides (`/blog/openjot/`), which hold the FAQ that left this page.

# The OpenJot page is one hero and one strip

On 2026-12-08 the owner asked for the OpenJot page to be very simple, with the minimum of text. After
[ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md) and its 2026-12-07
amendment, the page still carried a features section with six titles, a privacy section with four
claims and a paragraph behind each claim's Details, a five-question FAQ, and a closing block that
repeated the sign-up's link. The hero already held the sign-up, the goal and the app; everything under it
was more words than the page needed.

## Decision

- **The page is the hero, then one strip.** The Features, Privacy, FAQ and closing sections go. One strip
  follows the hero: four short items, each a Slab Cut icon and a title, in the order the app reads slips,
  sorts them, keeps them on the phone and costs nothing. The strip has no numbers, no mascot and no
  sentence. Under it come the banking apps the app reads, then one line that links the privacy policy
  and the terms.
- **The strip's heading is visually hidden.** Its `h2` is the features heading, `sr-only`, so the section
  keeps its name for a screen reader without a visible heading.
- **The sign-up and the goal counter say less.** The sign-up loses its eyebrow and keeps its heading
  ("Help OpenJot get on Google Play"). The goal counter keeps its count and its bar, and loses the sentence
  under them. The hero's lede is one sentence, and the tester note says the email is used only for this
  test and then deleted.
- **`#install` moves to the hero's copy column.** The column holds the sign-up, so an inbound
  `/openjot/#install` link still lands on the sign-up, as [ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md)
  asks of the closing block it replaces.

## Consequences

- The Structured data states no `FAQPage` for OpenJot. Its block names the WebSite, the Organization and
  the app. [ADR 0030](./0030-the-structured-data-states-the-faq-the-page-shows.md) still holds: the block
  states the FAQ the page shows, and the page now shows none.
- The FAQ's answers leave the page: the MooJot rename, how to install through Google Play, the iPhone
  question, offline use, the price, and the MeowJot comparison link. This change moves none of them
  elsewhere on the Site.
- The privacy contact link leaves the page, and the tester note no longer says the email can be deleted
  sooner on request. The linked privacy policy still says both.
- The `MobileApplication` node's `featureList` follows the strip's four titles, so budgets, credit card
  statements and the CSV/JSON export drop out of it.
- The privacy detail paragraphs leave the page. The app's privacy policy (`apps/openjot/docs/privacy-policy.md`)
  carries the detail they gave: the photo access the app asks for, the Google ML Kit statistics, the
  investment price list and the optional usage statistics.
- The `/openjot/meowjot-alternative` redirect stays. The Worker still answers it with a 301 to the
  blog's comparison post, so an old link keeps working.
- The four OpenJot visual baselines are deleted. CI writes them again on the next browser run, as
  `apps/site/AGENTS.md` describes.

> Amended by ADR 0051 (2026-12-08): the strip became the sign-up section under the hero, and its four items are the hero's trust strip.
> Amended by ADR 0053 (2026-12-11): the owner asked for the worked sections back — a walkthrough, a feature list and a review now follow the sign-up. The FAQ and the privacy detail stay off the page.
