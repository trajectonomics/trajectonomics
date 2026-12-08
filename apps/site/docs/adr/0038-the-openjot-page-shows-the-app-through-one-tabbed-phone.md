---
status: superseded in part by 0039
---

# The OpenJot page shows the app through one tabbed phone and halves its words

[ADR 0032](./0032-the-site-serves-openjot-at-openjot.md) ported OpenJot's landing page whole: the
hero, four screenshots side by side, six feature cards, four privacy claims with their paragraphs, and
three install steps with the Chrome, Android, Play Protect and checksum help in full. On 2026-11-28 the
owner read the page and said it carried too much text and should be something a visitor can drive. The
page showed **617 English words** (871 with the collapsed FAQ) before the FAQ, header and footer, and a
visitor had to read them, not use them.

## Decision

- **One phone answers "what does it do", and the visitor drives it.** The four screenshots and the six
  feature cards become one section, "Inside the app": one phone frame on the left (on top below 64 rem)
  and four vertical tabs on the right, "Jots every slip" (home), "Shows where it went" (summary), "Thai
  or English" (the Thai home) and "Add by hand" (add record). Choosing a tab swaps the screenshot and
  its one-line caption (at most twelve words) with a short crossfade. The first tab is checked in the
  markup, so the page a visitor lands on shows the home screen with no choice made.
- **The tabs are a native radio group, and the swap is CSS.** Four `<input type="radio">` with one
  `name`, each inside a `<label>` drawn as a tab, and `:has()` on the section maps the checked value to
  its panel. Arrow keys move between tabs because that is what a radio group does; Tab reaches the
  checked one. The inputs are visually hidden but focusable, and the focused label paints the Theme's
  ring. With JavaScript off, and with a browser that does not support `:has()`, the first panel shows
  and the tabs still toggle their radios; nothing depends on a script. No JavaScript was added.
- **A screen reader hears the caption.** Each radio names its panel's caption in `aria-describedby`,
  so choosing a tab reads the tab's title and then its caption. A live region was not used: it needs a
  script to announce a swap that CSS makes.
- **The panels share one grid cell.** All four figures sit in the same track, so the frame keeps the
  tallest panel's height and the caption does not move the page under a tap. Only `opacity` animates,
  and only under `prefers-reduced-motion: no-preference` ([ADR 0019](./0019-the-sections-motion-plays-once-on-entry.md));
  there is no autoplay.
- **The features are chips, and the detail is one tap away.** Six small `<details>` whose summaries are
  the titles ("Reads slips from 20 apps", "Sorts itself", "Spots your own transfers", "Budgets", "Credit
  card statements", "Export CSV/JSON") keep their one-line copy behind the summary. Under them, one line
  of pills names the banking apps whose slips the app reads.
- **Privacy becomes four icon and title items.** A phone, a cloud with no line to it, a person with no
  account and two brackets in a circle are drawn inline in `currentColor`, one per claim. Each claim's
  paragraph, and the long tracking and ML Kit statement, sit behind that item's own Details. The policy,
  terms and contact links stay.
- **Install keeps three numbered steps of at most ten words, and moves the rest behind two
  disclosures.** "Trouble installing?" holds the Chrome "Download anyway" help, the unknown-apps
  settings walkthrough, the Play Protect tip and the update note; "Check the file" holds the
  SHA256SUMS line, the signing fingerprint verbatim (still `OPENJOT_SIGNING_FINGERPRINT`), the checksums
  link and the warning. Both are closed at first.
- **The in-app browser note is not a disclosure.** It sits under the hero's download button, open to
  read: a visitor whose download fails inside Instagram, LINE or Facebook would not think to open it.
- **The FAQ and the closing section are untouched.** [ADR 0030](./0030-the-structured-data-states-the-faq-the-page-shows.md)
  requires the Structured data to state the FAQ the page shows, so its words do not move; every FAQ item
  was already collapsed by default. The closing call to action is unchanged.
- **Every string stays in the dictionaries, in both Languages.** `openjot-dictionary.ts` gains
  `tourTabTitles`, `chipsLabel`, `supportedAppsLabel`, `supportedApps`, `privacyDetails`,
  `troubleTitle`, `installChromeNote`, `installUnknownAppsNote` and `checkFileTitle`, and loses the two
  unused section eyebrows/headings. Thai shortens its own existing strings rather than translating new
  English copy; the proper names of the banking apps are shared by both Languages.

## The cut, measured

The count is the text a visitor can read in the built page's `main`, with every closed `<details>` body
removed and the consent card excluded, segmented with `Intl.Segmenter`. "After" includes the open
in-app browser note (20 English words, 18 Thai):

| Language | Before | After | Change |
| --- | ---: | ---: | ---: |
| English | 617 | 313 | −49.3% |
| Thai | 718 | 374 | −47.9% |

The page's gzip HTML is about 8.7 kB of its 50,000-byte budget ([ADR 0005](./0005-page-weight-and-web-font-budget.md)),
and the program JavaScript is unchanged: the tour, the chips and the disclosures are CSS and native
elements.

## Considered Options

- **Keep four screenshots and add tabs above them.** Rejected: the side-by-side row is what made the
  page long, and four pictures of one app say less than one picture the visitor chose.
- **A `<button>` group driven by a small script.** Rejected: it fails with JavaScript off, needs a
  script inside the 5,000-byte budget, and re-implements what a radio group already does.
- **`display: none` between panels.** Rejected: the stage would jump as each panel's height differed,
  and a fade needs both panels laid out in the same cell.
- **Rotate the tabs automatically.** Rejected: the owner asked for a page the visitor drives, and a
  page that moves while it is read is what ADR 0019 removed.
- **Move the FAQ behind a "show all" control or drop it.** Rejected: ADR 0030 ties the Structured data
  to the FAQ the page shows, and the answers are what a search result cites.
- **Delete the privacy paragraphs.** Rejected: they state Google ML Kit's own statistics and the
  website's cookie rule, which the page's claims depend on. They move one tap down instead.

## Consequences

- The tour, the chips and the install disclosures are new built markup; the visual baselines for the
  OpenJot page (desktop and phone, in both Languages) change and are regenerated in CI, per
  `apps/site/AGENTS.md`.
- `apps/site/e2e/openjot.e2e.ts` checks the swap by click and by arrow key, and that the install
  disclosures are closed at first; `no-script.e2e.ts` checks the swap by click with JavaScript off.
- The page has no new program JavaScript, no new image and no new font. A later fifth screen is one
  more radio, one more panel and one more label in `src/styles/openjot-tour.css`.

> Amended by ADR 0046 (2026-12-06): the install steps and their two disclosures, the checksum and the fingerprint are gone from the page; one plain answer on installing stays in the FAQ.

> Amended 2026-12-08 ([ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)): the Features, Privacy, FAQ and closing sections are gone; the page is one hero and one strip, and the privacy detail is in the privacy policy.
