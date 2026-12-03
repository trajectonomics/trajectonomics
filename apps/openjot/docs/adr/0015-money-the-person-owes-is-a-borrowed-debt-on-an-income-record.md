---
status: accepted
date: 2026-12-03
---

# Money the person owes is a borrowed debt on an income record

## Context

ADR 0013 records money owed **to** the person: a debt is part of a spending record, and a payback
is an income record that does not count as income. It left money the person owes others for later.
The owner asked for it on 2026-12-03: an income record should be able to say "I owe this back",
mirroring "Someone pays this back" on spending. They also asked for each Person to carry a phone
number, a photo and a note, and for a debt to carry a photo (the bill, a receipt, a chat
screenshot).

ADR 0013 stays in force. This record adds the second direction and the new fields, and names every
rule of ADR 0013 that changes.

## Terms

- **Direction**: a debt is **owed to you** (`lent`, `reimbursement`; ADR 0013) or **you owe**
  (`borrowed`). Direction is derived from the kind, never stored.
- **Borrowed debt**: a part of one **income** record that the person owes a Person back: money a
  friend lent them, an advance they must return.
- **Repayment**: a **spending** record that pays back the person's borrowed debts to one Person.
  It is the mirror of a payback. The UI calls both "Paid back"; the engine keeps both names.
- **Non-budget** (ADR 0013, widened): spending that is owed back or repays a borrowed debt, and
  income that is a payback or is borrowed. Budgets and the default totals leave all four out.

## Decision

### Records

1. `debts.kind` gains `borrowed`. Only income records carry `borrowed` debts; only spending records
   carry `lent` and `reimbursement` debts (refused otherwise: `debt_kind_mismatch`). A record keeps
   its full amount and moves its wallet slot as ADR 0009 says: the borrowed money did arrive.
2. An income record that carries borrowed debts always has `counts_as_income = 1`: its borrowed
   part is what stays out of income, and the rest (if any) is real income. Saving such a record
   with `countsAsIncome: false` stores `1`.
3. A repayment is a spending record linked to the borrowed debts it pays by `debt_payments` rows,
   exactly as a payback is linked to the debts it pays (ADR 0013 rule 3). All of one repayment's
   debts belong to one Person. It lowers its wallet like any spending.
4. A record is either a **debt carrier** (it has debts) or a **payback / repayment** (it has
   payments), never both (`payback_with_debts`).
5. State, outstanding and status are derived exactly as ADR 0013 rule 4 says, for every kind.
   A forgiven borrowed debt means the Person let the person off.
6. **Non-budget part of a record** (replaces ADR 0013 rule 5's record sum):
   - each debt on the record contributes its `amount`, or `min(paid, amount)` once forgiven (for
     `borrowed`, a forgiven remainder was never going back, so it becomes the person's income);
   - a repayment contributes the sum of its payments. Money on a repayment beyond what the Person
     was owed stays unallocated and **counts as budget spending**: it left the wallet and repays
     nothing. (A payback's surplus stays out of income, because its whole record has
     `counts_as_income = 0`; that ADR 0013 rule is unchanged.)
   - **Budget amount** = `amount − non-budget part` for spending, and for income with
     `counts_as_income = 1`. Income with `counts_as_income = 0` has budget amount 0.

### Schema

```sql
ALTER TABLE people ADD COLUMN phone TEXT;        -- trimmed, NULL when empty
ALTER TABLE people ADD COLUMN note TEXT;         -- trimmed, NULL when empty
ALTER TABLE people ADD COLUMN photo_path TEXT;   -- 'photos/<id>.jpg', NULL when none
ALTER TABLE debts ADD COLUMN photo_path TEXT;    -- same form
```

Each `ALTER` runs only when `pragma_table_info` lacks the column, so `init_db` stays idempotent.
`debts.kind`'s `CHECK (kind IN ('lent', 'reimbursement'))` cannot be altered in SQLite. The
migration rebuilds `debts` once when its stored `CREATE TABLE` text (`sqlite_master.sql`) lacks
`'borrowed'`, following SQLite's documented table-rebuild procedure: `PRAGMA foreign_keys = OFF`
**before** the transaction (the pragma is a no-op inside one); then in one transaction create
`debts_new` with `CHECK (kind IN ('lent', 'reimbursement', 'borrowed'))` and the `photo_path`
column, copy every row, drop `debts`, rename `debts_new` to `debts`, recreate both indexes, and
require `pragma_foreign_key_check('debts')` and `pragma_foreign_key_check('debt_payments')` to
return no rows before committing (only these two tables, so an unrelated dangling key cannot block
it); then
`PRAGMA foreign_keys = ON` (restore the previous value). `debt_payments` keeps referencing
`debts` by name, so its rows stay linked. A failed rebuild rolls back, is logged and does not stop
the app from opening: the old table stays, and only a `borrowed` debt is refused by its `CHECK`
until a later start rebuilds it. A fresh database is created with the new `CHECK` directly.

The view is dropped and recreated on every start (`DROP VIEW IF EXISTS record_non_budget`), so an
installed app picks up the new definition:

```sql
CREATE VIEW record_non_budget AS
SELECT record_id, SUM(part) AS non_budget_satang FROM (
    SELECT d.record_id AS record_id,
           CASE WHEN d.forgiven_at IS NULL THEN d.amount_satang
                ELSE MIN(d.amount_satang,
                         COALESCE((SELECT SUM(p.amount_satang) FROM debt_payments p
                                   WHERE p.debt_id = d.id), 0))
           END AS part
    FROM debts d
    UNION ALL
    SELECT p.record_id, p.amount_satang
    FROM debt_payments p JOIN debts d ON d.id = p.debt_id
    WHERE d.kind = 'borrowed'
) GROUP BY record_id;
```

Payments toward `lent` and `reimbursement` debts are not in the view: their payback records are
already out of income through `counts_as_income = 0`.

### Totals

- **Budget view, the default everywhere** (ADR 0013, widened): every total counts a record's budget
  amount, income included. Home's income total and day income, the spending strip, budgets, Summary
  and Compare change from "income where `counts_as_income = 1`, full amount" to "income where
  `counts_as_income = 1`, `amount − non-budget part`". A record whose budget amount is 0 drops out
  of category and tag breakdowns.
- **`includeNonBudget`** (Summary and Compare) adds, besides ADR 0013's three entries:
  - income: each borrowed record's non-budget part as `nonbudget:borrowed` ("Borrowed");
  - spending: each repayment's non-budget part as `nonbudget:repayment` ("Paid back"); a
    repayment's unallocated surplus stays in its own category (usually none).
  Headline totals include them, so remaining stays the period's cash flow.
- Budgets never include non-budget amounts. Wallet balances are unchanged.
- Home's open-debt summary returns both directions: owed to you (count and outstanding) and
  you owe (count and outstanding).

### Writes

- **Saving a record**: the `debts` list is accepted on income records too. Every ADR 0013 refusal
  applies, plus `debt_kind_mismatch`, plus `payback_with_debts` when the record has payments (or
  the input links a payback) and the list is not empty. A listed debt with an `id` keeps its
  direction: changing `lent` or `reimbursement` to `borrowed`, or back, is `debt_kind_mismatch`,
  because its payments belong to a payback or a repayment. `debts_need_spending` keeps its code and
  now means "a transfer cannot carry debts, and a record with debts cannot change kind".
- **Linking** (`payback: { personId }`) is accepted on spending records too. On income it
  allocates over the Person's open owed-to-you debts and sets `counts_as_income = 0` (unchanged);
  on spending it allocates over the Person's open borrowed debts and leaves the record's other
  fields alone. Same order (oldest debt record date, then `created_at`, then id) and the same
  `min(outstanding, left)` rule. `payback_needs_income` keeps its code and now means "a transfer
  cannot be a payback". When the kind changes, the record's payments are deleted (was: when it
  stops being income).
- **Paying back** (`pay_back`): the listed debts must all have one direction, and a `direction`
  the input names must agree with it (`invalid_payback`).
  Owed-to-you debts get a payback income record (unchanged). Borrowed debts get a repayment
  spending record: `category_id` NULL, payee the Person's name, note "Paid back", the given wallet
  slot and date. With no `debtIds`, the input's `direction` (`"owedToYou"`, the default, or
  `"youOwe"`) picks which of the Person's open debts to pay, oldest first. An amount above what is
  owed is written in full; on a repayment the surplus counts as spending (rule 6).
- **Forgiving** a borrowed debt works as ADR 0013 says.
- **Updating a wallet's balance** (`reconcile_balance`): `paybacks` is accepted for a negative
  difference too. With a positive difference every listed debt must be owed to you; with a
  negative one every listed debt must be borrowed (`invalid_payback` otherwise). Each amount is at
  most that debt's outstanding, and their sum at most the difference's size
  (`paybacks_exceed_difference`). A negative difference writes one repayment record per Person
  (payee the name, note "Paid back", category NULL), then the adjustment for any remainder, then
  the anchor, whose `set_at` stays after every record's `created_at` (ADR 0009).
- **Deleting** an income record with borrowed debts deletes its debts and their payments; its
  repayment records stay and their spending becomes budget spending, because nothing ties it to a
  debt any more. Deleting a repayment deletes its payments, so its debts reopen.
- **People** (`save_person`) takes optional `phone`, `note` and `photoPath`:
  - `phone`: trimmed, empty is NULL, at most 32 characters of digits, spaces and `+ - ( )`
    (`invalid_phone`);
  - `note`: trimmed, empty is NULL, at most 500 characters (`invalid_note`);
  - `photoPath`: NULL, or `photos/` followed by 1 to 64 of `[A-Za-z0-9_-]` and `.jpg`
    (`invalid_photo`);
  - with an `id`, the input replaces all three (absent counts as NULL); without an `id`, a reused
    Person (same `contact_key` or name, ADR 0013) keeps their values and only gains the ones they
    lack.
- **A debt's photo**: `DebtInput.photoPath` follows the same rule and the same form; a listed debt
  with an `id` takes the listed value (absent counts as NULL), so the record sheet sends each
  debt's current photo back.
- **Photo files** live in the app's private files directory under `photos/`, written and read only
  by the Android side (`MooJotAndroid.pickPhoto`, `readPhotoDataUrl`). The engine stores the
  relative path only. `photo_paths_in_use` returns every `people.photo_path` and
  `debts.photo_path`; on start the app passes that list to `MooJotAndroid.prunePhotos`, which
  deletes any file in `photos/` that is not listed and is more than a day old (a picked photo the
  person has not saved yet survives).
- **Backup**: `export_backup_json` adds `phone`, `note` and `photoPath` to each Person and
  `photoPath` to each debt. The photo files are not in the backup, like slip images.

### Privacy

A Person's phone, note and photo, and a debt's photo, stay in the app's database and private files
on the phone. They are never sent to analytics, feedback or any server, and no event carries them.
The contacts picker uses `ACTION_PICK` on `ContactsContract.CommonDataKinds.Phone.CONTENT_URI`,
which grants a one-time read of the one number chosen (name, lookup key, number, photo thumbnail),
so the app still needs no `READ_CONTACTS` permission. If the thumbnail cannot be read under that
grant, the Person gets no photo and the person can pick one from the gallery.

## Considered options

- **Borrowed money as income with `counts_as_income = 0`, and repayments as a new spending flag.**
  Rejected: a flag cannot say which debt was repaid or how much is still owed, and a new spending
  flag would add a second exclusion rule to every spending total. The view already is the one
  definition every SQL total reads; widening it changes no query that already joins it.
- **A repayment's surplus out of the budget, like a payback's.** Rejected: an overpayment left the
  wallet and settles nothing, so it is the person's own spending. A payback keeps its rule only
  because its whole record has `counts_as_income = 0`.
- **"Someone paid for me" (no wallet movement now, real spending when repaid).** Not in this
  version. The person records the expense when they pay the friend back; it then counts in the
  budget as ordinary spending, which is what it is.
- **Photos as base64 in SQLite.** Rejected: a 1,280px JPEG in every list query would make each
  Debts and Home load heavy. Files plus a relative path keep the rows small.
- **Reading the contact's photo with `READ_CONTACTS`.** Rejected: a contacts permission for one
  avatar is not worth the prompt; the gallery is the fallback.
