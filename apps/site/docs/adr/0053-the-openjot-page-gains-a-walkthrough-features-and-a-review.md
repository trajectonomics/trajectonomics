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
  the records the app made of it, the month's summary as bars — drawn in text (since amended below to
  screenshots), each picture with a text equivalent and a sample-data note, closing on four figures
  (20 apps, a year of slips, 279 merchant rules, 0 servers). A feature list (`#openjot-capabilities`): twelve capabilities the app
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

## Amendment: the pictures are the app's own screens (2026-12-11)

Later the same day the owner found the text-drawn pictures too plain — the page read as words, not as
the app. Per `DESIGN_PRINCIPLES.md` (show, don't tell), the walkthrough's three pictures are now
screenshots of the app Demo — the scan buttons, the logged records, the summary treemap — each cropped
by its frame to the band that tells its step, with alt text and the sample-data note kept. The feature
list's first and fourth cards are wide and carry screenshots (scan, budgets), as the home's wide cards
carry the desktop app; the last card is wide without one so the three-column rows close. The screenshots
are made by `apps/site/scripts/openjot-shots.ts` from the Demo build in `dist` (the build the page
hosts), one file per Language under
`public/openjot/`, each under 90 KB. The hero's live-demo phone is unchanged.

## Amendment 2: corrections from the review round (2026-12-11)

Three reviewers (visual-first, accessibility/guards, truthfulness) then read the page as built. Their
accepted findings amend the decision above:

- **The merchant-rule count is 279, not 247.** 247 was a stale string in the app's Settings screen;
  `BUILTIN_RULES` and the store listing both say 279. The page and this ADR's decision bullet are
  corrected by this note; the in-app string is fixed separately.
- **Screenshots are pre-cropped bands, shown whole** (`openjot-shots.ts` cuts each band in the
  generator, ending on a border of the app's own UI), replacing the CSS `object-position` crops that
  sliced tiles, tabs and rows mid-element. The scan screen appears once (walkthrough step 1); the
  feature list's only screenshot is the budgets card (card 4), whose band now includes the
  average-per-day row its copy and alt text describe.
- **The four-figure strip is gone.** Its numbers repeated the step and card copy directly beneath
  them, and "0 servers" was unqualified — Sync is opt-in and stores encrypted records on a server.
  The hero strip's third item now reads "on your phone by default".
- **Claims carry their conditions.** Out-of-budget items do not count against the budget (the
  Summary's include-non-budget toggle can count them again); own-transfer spotting needs a recognised
  signal (the owner's name on both sides, or a taught account); CSV/JSON export are two exports and
  the JSON file is the backup (no restore is claimed); the treemap is by category with tags listed;
  the hero no longer logs "every expense", only the spending on bank slips it reads.
- **The review is framed as the founder's post**: eyebrow "From the founder", the Thai quote marked
  lightly edited, the English marked lightly edited and translated, and its link labelled as Thai.
- **No capability card carries a mascot**; the chart robot by the heading is the section's one.
  The first and last cards stay wide text-only so the rows close exactly.
