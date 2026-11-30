# A household states gender, work, marriage and a presentation-only pot

Status: accepted. Not yet released.

The onboarding flow (#1092) asks for facts that shape its own screens rather than the plan's
figures: a person's gender, which suggests a life expectancy and picks an avatar; their work, which
decides which pay row is offered and its default; whether a pair is married, which decides whether
the tax checklist asks about filing; and what each adult puts into the household's one pot, which
the final picture shows as their own words. None of the four belongs in a Scenario document, whose
model `sim-core` owns (ADR-0024), and none changes a figure. The household beside the document is
where ADR-0048 already keeps what a person says about their people.

## Decision

- **Household `schemaVersion: 3` adds four optional keys.** A person may state `gender` (`woman` or
  `man`) and `work` (one of `office`, `government`, `teacher`, `health`, `tech`, `business`,
  `freelance`, `student`, `homemaker`, `retired`, `other`). The document may state `married`, whose
  only value is the literal `true`, and `pot`, a list of `{ person, amount, frequency: "monthly" }`.
  Absent means not listed or not said; there is no default, and the schema's worked example is
  documentation, never a default.
- **Adults only.** `gender` and `work` are refused on a dependent at `people.<n>.gender` and
  `people.<n>.work`, because a dependent has no avatar outfit and no pay row. `married` is refused
  at `married` when the household has no partner.
- **The pot is one entry per adult, at most.** `person` must name the holder or the partner, else
  `pot.<n>.person`; a repeat is refused at the same path. `amount` is a decimal string of zero or
  more in the plan's currency, refused at `pot.<n>.amount` when malformed, negative, or carrying
  more places than the currency has. THB is the only currency v1 supports (ADR-0005), so its two
  places are the precision checked. `frequency` is the literal `"monthly"`. Amounts are text, never
  floats.
- **Versions keep their bytes.** Version 1 and 2 households parse and are re-written unchanged; a
  v3 key in either is refused at its own path with a hint to set `schemaVersion: 3`, as ADR-0076
  refuses `owners` in version 1 (the #507 pattern). Version 2 and later state `owners`, as before;
  version 3 adds to that shape. There is no database migration: the household already lives in the
  Scenario's JSON column.
- **Presentation only; the engine never reads them.** No projection, `fi`, chance or tax result
  reads `gender`, `work`, `married` or `pot`; a plan projects byte-identically with and without
  them. `married` informs the Dashboard's filing-status default, and the CLI itself derives nothing
  from it: a two-earner plan still states its filing choice (ADR-0075). The plan counts the
  household as one pot, so `pot` changes no figure.
- **The rest of the CLI carries them as ordinary household fields.** `scenario show` prints them in
  both forms, backup, export and restore carry them as the household's canonical text, and
  `traj schema scenario household` publishes them with a version 3 worked example. The Dashboard's
  contract decodes the same optional keys.

## Considered options

**Deriving the filing status from `married`** was rejected. ADR-0075 says the plan states its
filing choice and the CLI never picks it; a marriage flag is one input the Dashboard uses to ask a
better question, not a decision the CLI may take on the person's behalf. A married pair filing
separately and an unmarried pair read back the same without it.

**Putting gender, work or the pot in the Scenario document** was rejected. `sim-core` owns the
document and its `check()` (ADR-0024), none of the four changes a figure, and a document field
would move the `contentHash` and make `fork` and `diff` report a change that changes nothing.

**Storing the pot amount as a number** was rejected for the same reason every amount in the CLI is
text: no float arithmetic, and a decimal string can state the currency's exact places.

## Consequences

A version 1 or 2 household that a person reads today keeps reading, and its stored bytes do not
change. A build older than this refuses a version 3 household at the household schema check, so a
read that parses it fails as `internal` there, as an older build already fails on version 2. The
owner still states each person's `lifeExpectancy`; `gender` only suggests one in the setup, and the
stored value is the one anchors and the horizon use.

The four fields reach the Dashboard's onboarding flow, whose avatars, pay-row choice, filing
question and pot picture read them; the CLI's own commands only read and write them.
