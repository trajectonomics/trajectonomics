---
status: accepted
---

# The share card states the category

The owner renamed the product's category to "financial simulation software" and fixed its line:
"Open-source financial simulation software for the AI era". The home share card still printed the
demo's question ("When can I stop working?"), so a shared link opened on a question the page no
longer leads with, and the card's one line of words did not say what the product is.
[ADR 0036](./0036-the-home-share-card-shows-the-answer.md) still owns the card's picture, its chart
and its mascot; this record amends its "Everything the card draws", "alt text" and "checks" bullets, and
changes nothing else on the card.

## Decision

- **The caption is the category line.** `composeShareChart` draws `dictionary.shareCaption`, the
  owner's line, instead of `dictionary.actionQuestion`. `actionQuestion` stays in the Dictionary: the
  hero demo and `/llms-full.txt` still ask it.
- **Two lines at 40 px.** `share-caption.ts` splits the caption by `statementLines(caption,
  CAPTION_LINE_CHARS)` with `CAPTION_LINE_CHARS = 34` and composes one `statementText` per line at
  `MARGIN`, left-aligned in `colours.foreground`, on the baselines `CAPTION_FIRST_BASELINE + i *
  CAPTION_LINE_HEIGHT` (178 and 226). At 44 px on one line the caption runs past the mascot's left
  edge; two lines at 40 px clear the lockup above (bottom 136) and the knee's date label below (top
  about 254). Thai wraps at the one space the owner wrote into its line.
- **The picture and its description keep their shape.** The chart, the FI date, the label, the two
  years and the mascot are unchanged. `shareImageAlt` reads
  `${SITE_BRAND_NAME} — ${shareCaption}. ${shareChartAlt}`, so the alt still names the brand, the
  caption and the picture, in that order.
- **The checks hold the line.** Every Language's caption wraps to at most `CAPTION_MAX_LINES` lines, none longer
  than `CAPTION_LINE_CHARS`; the Thai card's two lines are pinned; the English card draws "Open-source financial simulation" and "software for
  the AI era" at 178 and 226; and the card no longer contains the demo's question.
