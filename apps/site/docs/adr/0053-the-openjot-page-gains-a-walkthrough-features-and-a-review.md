---
status: accepted
---

# The OpenJot page gains a walkthrough, a feature list and a review

On 2026-12-11 the owner asked for the OpenJot page to carry more: it had become too simple, and a
competitor's landing page — a worked "how it works", a feature list and a demo-like walkthrough —
shows what a visitor needs before installing. This amends [ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)'s
minimal page; [ADR 0051](./0051-every-page-takes-the-home-s-format.md)'s format still governs every
section (one eyebrow, one heading, one short lede, alternating surfaces).

## Decision

- **The hero, its trust strip and the sign-up stay as ADR 0051 left them.** `#demo` still names the
  live-demo phone and `#testers` the sign-up.
- **Three sections follow the sign-up.** An illustrated walkthrough (`#how`): three steps — the slip,
  the records the app made of it, the month's summary as bars — drawn in text, each picture with a
  text equivalent and a sample-data note, closing on four figures (20 apps, a year of slips, 247
  merchant rules, 0 servers). A feature list (`#openjot-capabilities`): twelve capabilities the app
  ships today, the out-of-budget mark among them. A review (`#review`): the founder's public post on
  X about that mark, quoted and linked to its source; the English page carries it in translation.
- **The FAQ and the privacy detail stay off the page**, as ADR 0049 decided: the guides hold the
  questions, the policy holds the detail. Nothing here resurrects them.
- **The banking-apps chips list all twenty apps** whose slips the app reads, from the app's own
  bank-icon manifest, not the six examples the page showed before.
- **The `MobileApplication` node's `featureList`** now spans the trust strip's four titles and the
  twelve capability titles, in the page's order.
- **No closing block returns** (ADR 0051 stands): the review is the page's last section.

## Consequences

- The browser check that asserted the page's shape now asserts the walkthrough, the twelve cards and
  the review present, and still asserts no FAQ, no closing block and no `FAQPage` structured data.
- The OpenJot visual baselines move again; CI refreshes them by the flow in `apps/site/AGENTS.md`.
- Every capability named is one the app already ships; the page gains no claim the app cannot keep.
