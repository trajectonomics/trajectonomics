---
status: accepted
---

# Money owed back is a debt on a spending record

People often pay for someone else: a friend's share of dinner, cash lent to a sibling, a work
taxi the company pays back. The money leaves the wallet, but it is not the person's own
spending, and most of it comes back later. Today OpenJot counts all of it as spending, so the
month looks worse than it is and budgets fill up with money that is not really gone. When the
money comes back, the person can already mark that income as not counting (ADR 0009's
`counts_as_income = 0`), but nothing ties it to what it paid back, so nobody can see who still
owes what.

The owner asked (2026-12-03) for a Debts screen on Home with the debts and the people who owe
them, linked to the phone's contacts; a one-tap "Done" that writes the money coming back; a
way to mark an expense as owed back; a Summary tick to include these non-budget items; and a
way to settle a debt while updating a wallet's balance.

## Terms

- **Person**: someone who owes the person money back: a friend, or a payer such as an employer.
- **Debt**: a part of one spending record that a Person owes back. Its **kind** is `lent`
  (a person owes it) or `reimbursement` (an employer, insurer or anyone else pays it back).
  The kind is a label; both behave the same.
- **Payback**: an income record that pays one Person's debts. It has `counts_as_income = 0`.
- **Non-budget**: the part of spending that is owed back, and income that is a payback. Budgets
  and the default totals leave both out.

This version records only money owed **to** the person. Money the person owes others is a later
decision.

## Decision

### Records

1. A debt belongs to one spending record (`debts.record_id`) and one Person. The record keeps its
   full amount and still moves its wallet slot exactly as ADR 0009 says: the money did leave.
2. A record may carry several debts (a split bill: Ann 400, Ben 400 of a 1,200 dinner). Their
   amounts sum to at most the record's amount. Only `kind = 'spending'` records carry debts.
3. A payback is an income record linked to the debts it pays by `debt_payments` rows
   `(debt_id, record_id, amount_satang)`. All of one payback's debts belong to one Person. It
   raises its wallet like any income and never counts as income.
4. A debt's state is derived, never stored:
   - `paid` = the sum of its payments;
   - `outstanding` = `max(amount − paid, 0)`;
   - status `forgiven` when `forgiven_at` is set, else `paid` when `outstanding = 0`, else `open`.
5. A debt's **non-budget part** is its `amount`, or `min(paid, amount)` once forgiven: a
   forgiven remainder was never coming back, so it becomes the person's own spending again.
   A record's non-budget part is the sum over its debts, and its **budget amount** is
   `amount − non-budget part`.

### Schema

Added by `init_db` on every start, idempotent like `add_wallet_schema`:

```sql
CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    contact_key TEXT,            -- Android ContactsContract LOOKUP_KEY when picked from contacts
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS debts (
    id TEXT PRIMARY KEY,
    record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id),
    kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement')),
    amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
    forgiven_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_debts_record ON debts(record_id);
CREATE INDEX IF NOT EXISTS idx_debts_person ON debts(person_id);
CREATE TABLE IF NOT EXISTS debt_payments (
    id TEXT PRIMARY KEY,
    debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
    record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments(debt_id);
CREATE INDEX IF NOT EXISTS idx_debt_payments_record ON debt_payments(record_id);

-- The one definition of a record's non-budget part (rule 5). Every SQL total reads it.
CREATE VIEW IF NOT EXISTS record_non_budget AS
SELECT d.record_id AS record_id,
       SUM(CASE WHEN d.forgiven_at IS NULL THEN d.amount_satang
                ELSE MIN(d.amount_satang,
                         COALESCE((SELECT SUM(p.amount_satang) FROM debt_payments p
                                   WHERE p.debt_id = d.id), 0))
           END) AS non_budget_satang
FROM debts d
GROUP BY d.record_id;
```

A Person stores a name and, when picked from contacts, the contact's lookup key. No phone
number, photo or other contact field is stored: the picker hands the app one contact with a
temporary read grant, so the app needs no `READ_CONTACTS` permission.

### Totals

- **Budget view, the default everywhere.** Home's totals and day totals, the spending strip,
  budgets, Summary and Compare count a spending record's budget amount. A record whose budget
  amount is 0 drops out of category and tag breakdowns. Payback income is left out, as every
  `counts_as_income = 0` record already is.
- **Summary and Compare take `includeNonBudget`** (the tick, off by default). With it on:
  - spending adds each record's non-budget part, split by debt kind into two breakdown entries
    with the ids `nonbudget:lent` ("Lent") and `nonbudget:reimbursement` ("To reimburse"); the
    record's own category keeps only its budget amount;
  - income adds every `counts_as_income = 0` record as one entry, `nonbudget:payback`
    ("Paid back");
  - a tag's total uses the record's full amount;
  - the headline totals and remaining include these, so remaining is the period's cash flow.
- Budgets never include non-budget amounts.
- Wallet balances do not change: they read records, which keep their full amounts.

### Writes

- **Saving a record** (`save_record`) takes an optional `debts` list. Absent keeps the record's
  debts; present replaces them: a listed `id` updates that debt, a listed debt without one is
  new, and an unlisted debt is deleted. It is refused when:
  - the record is not spending and the list is not empty, or the record has debts and its kind
    changes (`debts_need_spending`);
  - the amounts sum to more than the record's amount (`debts_exceed_amount`);
  - a debt's new amount is below what is already paid on it, or a debt with payments is
    left out of the list (`debt_has_paybacks`).
- **Linking a payback** (`save_record`'s optional `payback: { personId }`) is for an income
  record. It sets `counts_as_income = 0` and replaces the record's payments with an allocation
  over that Person's open debts, oldest first (by the debt's record date, then the debt's
  `created_at`), each payment `min(outstanding, what is left)`, until the record's amount is
  used up. Money beyond what the Person owes stays on the record, unallocated and not income.
  `payback: { personId: null }` removes the payments and leaves `counts_as_income` as the input
  says. Absent leaves the payments alone, but when the amount drops below the payments' sum
  they are trimmed newest debt first, and when the kind stops being income they are deleted.
- **Paying back** (`pay_back`) writes a new payback record and its payments in one transaction:
  for the given debts in the given order, or the Person's open debts oldest first when none are
  given. Same allocation rule.
- **Forgiving** (`set_debt_forgiven`) sets or clears `forgiven_at`. A forgiven debt has nothing
  left to settle: no payback, allocation or balance check pays it until it is un-forgiven.
- A payback or a balance check that names the same debt twice is refused (`invalid_payback`),
  and so is a payment above a debt's outstanding; a debt id that does not exist, or belongs to
  another Person, is refused with `unknown_debt`.
- **Deleting** a spending record deletes its debts and their payments; the payback records stay,
  as money in that does not count as income. Deleting a payback record deletes its payments, so
  its debts reopen.
- **Updating a wallet's balance** (`reconcile_balance`) takes an optional `paybacks` list of
  `{ debtId, amountSatang }` when the difference is positive. Each amount is at most that debt's
  outstanding, and their sum at most the difference (`paybacks_exceed_difference`). It writes
  one payback record per Person into the reconciled slot (payee: the Person's name, note
  "Paid back"), then the adjustment for any remainder, which still needs a resolution, then the
  anchor. The anchor's `set_at` stays strictly after every record's `created_at` (ADR 0009).
- **People** (`save_person`): the name is trimmed and 1 to 60 characters. Saving without an `id`
  reuses a non-archived Person with the same `contact_key`, else the same name compared without
  case, else creates one. Renaming a Person without a `contact_key` keeps their link. Archiving (`archive_person`) is refused while the Person has an open
  debt (`person_has_open_debts`); an archived Person keeps their history but leaves the pickers.
- **Backup**: `export_backup_json` adds `people`, `debts` and `debtPayments`.

## Considered options

- **A "Lent" category on the record.** Rejected. A split bill is part mine and part owed, so one
  category cannot say both; the record would forget what was bought; and forgiving a debt would
  have to change the category back. The non-budget entries in Summary are computed, so the
  category list, the categorizer and the guesser stay as they are.
- **One debt per record, a `debt_person_id` column.** Rejected: a split bill needs several.
- **A `settles_debt_id` column on the payback record.** Rejected: a friend who pays back three
  dinners in one transfer makes one record that pays three debts.
- **Storing each debt's status or a running "owed" total.** Rejected for the reason ADR 0009 gives
  for wallet balances: every write path would have to keep it right. Status and totals are
  derived from the debts and payments, so deleting or editing a record can never leave them
  wrong.
