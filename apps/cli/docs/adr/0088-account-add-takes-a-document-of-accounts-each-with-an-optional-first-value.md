# `account add` takes a document of accounts, each with an optional first value

Status: accepted. Not yet released.

Desktop onboarding asks for a screen of accounts — what a person has, what they owe, and what each is
worth today — and the Dashboard's rule is one Edit, one `traj` write (web ADR 0008). There was no
batch account add: the page had to print `traj account add` commands for a person to type, and every
screenful became one write per account. #1092 decided that the first Accounts screen is one Edit, so
the CLI takes the whole screen as one document (ADR-0020) and writes it as one transaction.

## Decision

- **`traj account add --file <path|->`** reads `{ date?, against?, accounts: [{ name, type, currency,
  parent?, value? }] }`. A document may not be mixed with a flag-form field (`invalid_input` naming
  both); a repeated name inside one document is `invalid_input` at the later row's `.name` before
  the store opens. `--template` prints a minimal document (ADR-0033), and
  `traj schema account add` publishes the document under `flag: "file"` (ADR-0054). Every row takes
  the flag form's own validation — no UUID-shaped name, one of the five types, a supported currency,
  an existing parent of the same type — through the same helper, not a copy of it.
- **A parent that already has Postings is refused, in both forms.** Adding the child would make
  that Account a Header Account that still holds Postings, and the next read of the Ledger throws
  `NON_LEAF_ACCOUNT` (ledger ADR-0003). The check is the row's, before the insert, so nothing is
  written: `NON_LEAF_ACCOUNT` at exit 3, a path of `parent` in the flag form and
  `document.accounts.<i>.parent` in the document form, and a hint that says to move the Postings
  or choose another parent. A parent with no Postings still takes a child. The document form no
  longer discovers the conflict later, as `transactions.<id>`, when the Ledger is read back.
- **Rows are ordered.** A later row's `parent`, and the top-level `against`, may name an account an
  earlier row created. The store resolves each parent inside the write, so a row sees what the
  earlier rows inserted; a parent nobody in the document or chart named is `not_found` at that row.
- **`date` and `against` are required when any row states a `value`, and optional otherwise.** Both
  come from the caller: no ledger command reads a clock (ADR-0018, ADR-0029). A bad date is checked
  before the store opens, so it wins over anything the ledger holds. `against` must be an unarchived
  income or equity Leaf Account in the valued account's currency, as `account value` requires.
- **`value` is a valuation, not an opening Posting.** The CLI computes the difference from the
  Balance with the ledger's `valuationEntry`, and the document's plan calls the same
  `account value` planner the batch form uses; no valuation arithmetic is reimplemented here. A
  debt is stated as the positive amount still owed, so a negative liability is refused with the
  existing `valuation_value_negative` hint instead of a silent flip. This avoids the sign trap of
  `tx add --opening`, where a debt has to be typed negative because the caller supplies the signed
  amount itself (ADR-0036). The plan's refusals name their row: `document.accounts.2.value`, for
  example, with the row's own hint preserved (ADR-0013, ADR-0020).
- **One IMMEDIATE transaction writes everything, or nothing.** `createAccountsWithValues` inserts
  the rows in order, reads the Ledger after the inserts, lets the valuation planner derive its
  Transactions, and appends them inside the same write. A refusal of any row, of the plan, or of an
  append rolls the whole write back: a type conflict on row 2 leaves row 1 uncreated, and a negative
  debt leaves no account and no Transaction. A busy database is `database_busy`, retryable as usual.
  `--dry-run` executes the same write and rolls it back (ADR-0019); minted ids are null.
- **Already true is `exists` (ADR-0021).** A row whose name, type and currency — and stated parent —
  already hold is `exists`, exits 0 and writes nothing. A row whose name exists with another type or
  currency refuses the whole document with `account_name_taken` (exit 5), because a same-name
  account of a different kind is a conflict a human must resolve, not an already-true write.
  **A value on an existing row is ignored and reported `skipped`, not written.** A re-run must be
  idempotent: the Dashboard sends the same document on a retry, and writing a second valuation for
  an account that already has one would move its Balance again, so the first screen's value would be
  silently overwritten. Creating the account and stating its first value are one act; if the account
  is already there, that act is done and its value is the caller's next, explicit `account value`.
  This idempotency rule covers rows the ledger already held, never two rows of one document.
- **The result** carries one row per input row — `name`, `id`, `status` (`created|exists`) and, when
  the row stated a value, its `status` (`added|unchanged|skipped`), the amount written and the
  valuation Transaction — beside `counts: { created, exists }`, `date`, `against` and `file`. It
  follows `account value --file`'s result, so one decoder reads the two valuation fields. A help
  example runs the document form under `--dry-run` in the contract test (ADR-0043).

## Considered options

**Two writes — `account add` for every row, then `account value` for every value** — were rejected.
They take two locks, and a failure between them leaves half a screen of accounts with no values;
the Dashboard would have to undo what it could not see. One document also gives the page one Edit,
which is the reason for the change.

**`tx import`** was rejected: it writes transactions against accounts that already exist and cannot
create an account (ADR-0025). Adding account creation to the CSV importer would give the CLI a
second wire contract for the same write and still leave the values as a separate step.

**Writing a value on an existing row** was rejected for the idempotency reason above. Refusing such
a row instead of skipping it was also rejected: that would make a retry of a completed onboarding
screen fail at exit 5, which is the class for a conflict a human must decide.

## Consequences

The store gains `createAccountsWithValues` beside `writePlanned`; both share the one `write` guard
and the same Ledger read-inside-the-lock. `input.required` no longer lists `name`, `type` or
`currency`, because `--file` and `--template` take none of them, and the usage line writes the
positional as `[name]`; the flag form's own missing inputs are still refused, in one `invalid_input`
whose `details` rows name every one of the three in `main`'s words. The document form's required
fields are checked before the document is read. `account add` now raises the valuation codes beside
the account codes, and the schema lists every one without duplicates. Under `--dry-run` every id
this document minted is null: the created accounts, a stated `against` it created, the valuation
Transactions and the postings that point at those accounts (ADR-0019). An `against` the document
stated and found in the chart is echoed even when every row is `exists`. All refusal paths are
dotted (`document.accounts.0.currency`) and name only the document's own fields: a valuation
refusal on a row is `.value`, never `.account`, and a hierarchy refusal is `.parent`, never
`.parentId`. A parent that already has Postings is that same `.parent` refusal, with
`NON_LEAF_ACCOUNT`, raised before the insert rather than when a later read finds the Header.
The Dashboard's `add-accounts` Edit can send one document per screen (#1092) without a
web ADR 0031-style exception to the one-Edit-one-write rule.
