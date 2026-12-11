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

## Amendment 3: alt accuracy and band borders (2026-12-11)

A second review round (visual-first, accessibility/guards, truthfulness; the truthfulness lens found
no false claim) amends the pictures and their words:

- **Alt text describes the band that ships.** The summary alts no longer claim a month label the crop
  cuts off, and name the By Category / By Tag tabs the band shows; the budget alt names the tabs and
  both average-per-day figures; the scan alts walk the Info rows between the buttons and the Bank
  Slips row, with the Thai row named as the Thai screen shows it. Salient alt words are pinned in
  `openjot-dictionary.test.ts`, and the budget image's dimensions are asserted in the features test.
- **Bands end on the next true border.** The budget band extends to the Total spending card's bottom
  border, the summary band trims its next-row sliver and lifts to include the mascot whole, the scan
  bands end at the Bank Slips row's bottom corners, and the records band takes the full width so its
  date rail is whole instead of amputated.
- **Step 1's words match its picture** (the Info screen's two scan entry points); the QR reading and
  year range moved to capability 1 with their conditions: the 1-year scan is chosen when offered,
  automatic scans cover the last 3 months, and the slip photo must still be in the album.
- **Capability 4's copy matches its gauge picture** (left per day, 6 months compared including this
  month); the treemap claim stays where its picture is (walkthrough step 3).
- Step titles share a baseline at desktop widths and each copy sits under its picture; the how-step
  screenshot wrapper is a `<div>`, not a captionless `<figure>`; feature indices are `aria-hidden`;
  the review's source link takes its own line so no separator orphans at a wrap.

## Amendment 4: a screen gallery and pictures on the wide cards (2026-12-12)

On 2026-12-12 the owner asked for more pictures on the page, in Mobbin's app-preview shape (a strip
of whole phone screens), with the Mobbin MCP server registered for the reference. Amendment 2's
"one picture in the grid" is lifted for the grid's three wide cards only, and a gallery section
between the walkthrough and the feature list carries the rest:

- **The gallery shows six whole screens** (wallet, debts, summary by tag and compared, and the
  record sheet by hand and edited), each whole at its natural size in a wrapping grid, with its
  title, one sentence and text equivalent. None repeats a walkthrough or feature-card screen, so no
  screen is shown twice. The grid wraps rather than scrolling sideways: the first build's sideways
  strip left its clipped titles and sentences unjudgeable by axe (`color-contrast` incomplete on
  every off-screen item), and a wrapping grid keeps every word inside the checks. The pictures are
  the app Demo's own screens, cut by `scripts/openjot-shots.ts` from
  `scripts/openjot-shot-views.ts`'s views; no Mobbin screenshot ships — Mobbin is the reference for
  the gallery's shape only.
- **The three wide feature cards carry screenshots** after their copy: the Bank Slips & Auto-Scan
  screen on the first, the budget card on the fourth (unchanged), and the App lock rows on the last.
  The grid closes as before (wide + one, one + wide, three, three, one + wide); the small cards stay
  text-only and mascot-free.

## Amendment 5: feature copies shortened to one breath (2026-12-12)

The owner found the feature cards still text-heavy. Following Mobbin's finance-app feature sections
(Monarch, Origin), each capability copy is now one short sentence of about fifteen words at most,
benefit first. No fact was dropped to get there: capability 1 keeps its Amendment 3 conditions
(1-year scan when offered, 3-month automatic scans, slip still in the album), capability 4 keeps
this month in its compared six, and every figure (279 rules, six months, the eight statement
issuers) stays.
