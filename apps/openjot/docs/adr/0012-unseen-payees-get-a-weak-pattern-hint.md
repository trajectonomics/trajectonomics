---
status: accepted
---

# Every uncategorised record gets a guess

> The cold-start fallback below (most-used category, else `cat_food`, at
> `confidence = 0.0`) is superseded by the #1488 decision of 2026-12-08: a record
> no tier ranks gets no suggestion, and Home draws no guess on it. The ranked
> pattern tier, its removed gates and the hollow dot still apply.

OpenJot suggests a category for an uncategorized spending record from the person's own
confirmed history (`src-tauri/src/suggest.rs`). The first two tiers need something to carry
them: a dictionary or user rule, or a brand word the winning class has already seen. Amount,
time of day and account also shaped the Naive Bayes posterior, but the third `pattern` tier
was gated on twenty confirmed examples, a 0.45 posterior and a 0.15 margin. A new install, a
month of light use or a near-tie therefore left many records with no dot at all.

The owner's decision (2026-12-02) is to guess every record and learn from that. A guess the
person ignores costs nothing; a blank row asks them to open the picker and choose from
scratch, and every confirmation is exactly the training data the model was missing.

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
   account token. The payee text is never read. The example-count, confidence and margin gates
   are gone: with at least `MIN_CATEGORIES` classes in the confirmed history it returns the
   top-ranked class and its posterior, and equal scores go to the lower category id. If there
   is nothing to rank (no confirmed examples yet, or only one class), the cold start answers
   instead: the active spending category used by the most records, confirmed or not (ties by
   category id ascending), else `cat_food` while it is still an active spending category, else
   no suggestion. The cold start carries `confidence = 0.0`. Either way the tier reports
   `basis = "pattern"` and draws **one hollow dot**, and its popup says
   "Maybe {category}? From your usual amount and time" instead of "Suggested: {category}".
   Because the tier always answers, a near-tie is no longer silence: the
   category-id-ascending winner gets the hollow dot.

The category-must-be-an-active-spending-category check still applies to every tier. A ranked
pattern class that is no longer active is skipped for the next one, and the cold-start category
is chosen only from active categories.

`features_of` and `predict_pattern` share one `context_tokens(&Features)` helper, and `predict`
and `predict_pattern` share one `rank` helper that holds the Naive Bayes scoring, the log-space
softmax and the category-id-ascending tie-break. The math lives once.

The built-in dictionary gains the Thai dishes and drinks that were missing (ผัดไทย, หอยทอด,
กะเพรา, ข้าวผัด, ข้าวขาหมู, โจ๊ก, ต้มยำ, ราดหน้า, ชาบู, ชาไข่มุก, ...), so a record written
before the word existed still gets the `rule` tier.

## Consequences

- Every uncategorised spending record on a normal install now gets a dot: a rule, a brand, or
  the hollow pattern guess. The only records without one are those in a ledger with no active
  spending category, such as one where every category has been archived.
- The guess can be wrong: a small morning payment to a person may be food in one month and a
  loan repayment in the next. The hollow dot and the "Maybe" copy are the safeguard; the person
  still confirms every category, and a wrong tap is one undo away like any other edit. A
  pattern guess is never applied without that tap.
- Every confirmation trains the model. The first taps move the record's payee and context into
  the confirmed history; once two categories have confirmed examples the ranked pattern guess
  replaces the most-used fallback, and a brand takes over once the winning class has seen the
  payee. The model never learns from a dotted guess until the person taps it.
- The cold start is a prior, not a prediction: with no confirmed history it picks the category
  the ledger already uses most, which is the least surprising guess available, and
  `confidence = 0.0` keeps the dot from reading as certainty.
- Determinism is unchanged: ordered maps, a fixed token order and the same tie-break, so the
  same history always yields the same hint, including the cold-start fallback (record count
  first, category id second).
- No schema change and no new table. The tiers read the existing `records`, `categories`,
  `payee_rules` and `slips` tables.
- The rule tier runs the categorizer's rules at suggestion time, not only at write time, so a
  user rule or dictionary word added later applies to records already on screen.

## Why not let the brand model use amount and time directly

That is exactly what `predict` already does: the buckets are tokens in the same model. The
brand gate is what stops them from carrying a brand-looking guess on their own. Keeping the
gate and letting a separate, visibly weaker tier answer every record lets the signal help
without pretending it is a brand; the hollow dot and the Maybe copy carry the uncertainty, and
the tap is still required.
