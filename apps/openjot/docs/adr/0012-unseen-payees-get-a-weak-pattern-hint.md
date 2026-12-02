---
status: accepted
---

# Unseen payees get a weak pattern hint

OpenJot suggests a category for an uncategorized spending record from the person's own
confirmed history (`src-tauri/src/suggest.rs`). Until now a suggestion needed a **brand** to
carry it: a Latin brand word the winning class had already seen, or a Thai brand whose
character trigrams mostly matched one confirmed example. Amount, time of day and account only
shaped the Naive Bayes posterior; they could never open the gate.

That left two kinds of record with no help at all:

- a PromptPay transfer to a person the app has never seen (`SIRORUT MAYDE ompt`, `KHUD`,
  `KOCHANAN Prompt`), where there is no brand to learn;
- a record whose text is a dish (`ผัดไทย หอยทอด`) written before the dictionary knew that word.

The first is the common case for a personal ledger: most payments go to people, not chains.
The second is a dictionary gap, but it also shows that the record's own text can be enough.

The refusal to guess from amount and time was deliberate: those buckets describe *when* and
*how much*, not *what*, so a guess built from them alone has no text anchor and would read like
a brand guess it is not. The answer is not to weaken the brand gate, but to add a visibly
weaker tier beside it.

## Decision

`RecordSuggestion` carries a `basis`, and each record is tried against three tiers in order.
The first tier that yields an active spending category wins; nothing is ever applied
automatically, and all three only feed the existing suggestion dot and confirm popup on Home.

1. **`rule`**: the categorizer's own local match (`classify_local`): user rules, then the
   built-in dictionary, then its safe OCR subset, read from the record's payee, note and slip
   OCR. It is certain, so `confidence = 1.0` and three filled dots. It also covers a record
   written before a dictionary word existed.
2. **`brand`**: the existing `predict`, unchanged: the brand gate decides, and the dots come
   from `dots_for` as before.
3. **`pattern`**: `predict_pattern`, reached only when the first two give nothing. It scores
   the same trained model on the context tokens alone: amount bucket, time-of-day bucket and
   account token. The payee text is never read. It is gated harder than a brand:
   `MIN_PATTERN_EXAMPLES = 20` confirmed examples, at least `MIN_CATEGORIES` classes,
   `confidence >= MIN_PATTERN_CONFIDENCE (0.45)` and
   `confidence - runner_up >= MIN_PATTERN_MARGIN (0.15)`. It always draws **one hollow dot**,
   and its popup says "Maybe {category}? From your usual amount and time" instead of
   "Suggested: {category}".

`features_of` and `predict_pattern` share one `context_tokens(&Features)` helper, and `predict`
and `predict_pattern` share one `rank` helper that holds the Naive Bayes scoring, the log-space
softmax and the category-id-ascending tie-break. The math lives once.

The built-in dictionary gains the Thai dishes and drinks that were missing (ผัดไทย, หอยทอด,
กะเพรา, ข้าวผัด, ข้าวขาหมู, โจ๊ก, ต้มยำ, ราดหน้า, ชาบู, ชาไข่มุก, ...), so a record written
before the word existed still gets the `rule` tier.

## Consequences

- An unseen payee can now get a hint, but it can be wrong: a small morning payment to a person
  may be food in one month and a loan repayment in the next. The hollow dot and the "Maybe"
  copy are the safeguard; the person still confirms every category, and a wrong tap is one
  undo away like any other edit.
- The thresholds are deliberately conservative. Twenty examples and a 0.15 margin mean a new
  install, or a month with little history, stays quiet rather than guessing from priors. The
  pattern tier also needs two categories with enough history to compare, so a single-category
  ledger never produces one.
- Determinism is unchanged: ordered maps, a fixed token order and the same tie-break, so the
  same history always yields the same hint.
- No schema change and no new table. The tiers read the existing `records`, `categories`,
  `payee_rules` and `slips` tables.
- The rule tier runs the categorizer's rules at suggestion time, not only at write time, so a
  user rule or dictionary word added later applies to records already on screen.

## Why not let the brand model use amount and time directly

That is exactly what `predict` already does: the buckets are tokens in the same model. The
brand gate is what stops them from carrying a guess on their own. Removing the gate would turn
every record with a common amount and time into a confident-looking suggestion. Keeping the
gate and adding a separate, stricter, visibly weaker tier lets the signal help without
pretending it is a brand.
