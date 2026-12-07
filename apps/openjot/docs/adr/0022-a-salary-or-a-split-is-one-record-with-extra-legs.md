---
status: accepted
---

# A salary or a split is one record with extra legs

Root [ADR 0006](../../../../docs/adr/0006-the-shared-ledger-both-apps-write-accounts-and-transactions.md)
decision 4 gives a transaction two shapes beyond OpenJot's `simple` and `transfer`: a `salary`
(gross pay, the deductions taken from it, and the net pay that lands in a wallet) and a `split`
(any other balanced set of legs). OpenJot stays a single-entry app: a person sees records, not
postings. Issue #1356 asks for a Salary form under Income and, behind Settings → Advanced, an
editor for split transactions. This ADR decides how both are stored, checked, counted and shown.
It records figures only. How OpenRetire's Thai tax estimate treats each deduction is decided in
OpenRetire's tax ADRs, and nothing here encodes a tax rule.

"Split" here means one record's amount divided across categories. It is not "Split equally" on
the debts section (ADR 0013), which divides a bill among people.

## Decision

1. **A salary or a split is one `records` row plus rows in `record_legs`.** The record keeps
   what it has today: its kind, its amount (the effect on its wallet), its wallet and pocket,
   and its main category. The new table holds only the legs the record cannot:

   ```sql
   CREATE TABLE IF NOT EXISTS record_legs (
       record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
       position INTEGER NOT NULL,
       kind TEXT NOT NULL,
       category_id TEXT,
       label TEXT,
       amount_satang INTEGER NOT NULL,
       PRIMARY KEY (record_id, position)
   );
   ```

   `init_db` creates it with `CREATE TABLE IF NOT EXISTS`, so an older database gains an empty
   table and no existing row changes. Legs have no id of their own: ADR 0006 decision 5 merges
   `legs` as one field, so a save replaces all of a record's legs at once. #583 adds its sync
   columns to the record, not to its legs.

2. **A leg's `kind` says what it is.**

   | `kind` | Meaning | `category_id` | `label` | `amount_satang` |
   |---|---|---|---|---|
   | `tax-withheld` | Tax the employer withheld | null | null | > 0 |
   | `social-security` | Social security contribution | null | null | > 0 |
   | `provident-fund` | Provident fund contribution | null | null | > 0 |
   | `other-deduction` | Any other deduction from pay | null | the payslip's name for it, optional | > 0 |
   | `category` | One part of a split record | a category of the record's kind | null | see 3 |

   Amounts are signed satang, **debit positive**, as ADR 0006 decision 3 writes legs: a
   deduction is a debit (> 0), a part of a spending record is a debit (> 0), and a part of an
   income record is a credit (< 0). No leg is zero, and no amount's magnitude passes
   2^53 − 1.

3. **The legs always sum to zero, by construction.** A record with legs is read as a ledger
   transaction like this:

   | Leg | Account | Amount |
   |---|---|---|
   | Wallet | `records.account_id` | `+amount` on income, `−amount` on spending |
   | Main category | `records.category_id` | `−(wallet leg + Σ record_legs)` |
   | Each row of `record_legs` | its kind, or its category | as stored |

   The main category's leg is never stored: it is what makes the sum zero. Saving checks that
   it is non-zero and points the record's way (< 0 on income, > 0 on spending). For a salary
   this makes the main category's leg minus the gross pay: net + deductions.

4. **A salary** is an income record whose legs are one or more deductions and nothing else.
   - The record's amount is the **net pay**, its wallet is where the net pay landed, and its
     category is the system category `cat_salary`. The **gross pay** is not stored: it is the
     net pay plus the deductions.
   - At most one leg each of `tax-withheld`, `social-security` and `provident-fund`, and any
     number of `other-deduction` legs, up to 20 legs in all.
   - It counts as income (`counts_as_income = 1`), and carries no debts and no payback.
   - The sync mapper (#1355) writes it as ADR 0006's `salary` shape: `cat_salary` is the income
     account of kind `salary`, and each deduction kind is an account of that kind.

5. **A split** is a spending or income record whose legs are one or more `category` parts.
   - Each part's category has the record's kind, and differs from the main category and from
     the other parts.
   - The main category keeps the rest: the record's amount minus the other parts. Every part,
     the rest included, moves money the record's way: a debit on spending, a credit on income,
     never zero.
   - A split carries no debts and no payback, and is not a transfer, a buy or a balance check.
     A record that mixes deduction legs and category parts is refused for now.
   - A record received by sync with legs OpenJot cannot write (another wallet, a negative
     deduction) is #1355's to keep and show; this ADR does not widen what OpenJot writes.

6. **OpenJot's totals count what reaches the wallet.** A salary counts its net pay as income,
   as a record of that amount does today; its deductions are figures carried for OpenRetire, not
   spending, and they do not touch a budget, a wallet balance or a Summary total. A split counts
   each part under its own category in Summary, its comparison, budgets and the category list a
   Summary row opens; its record total, wallet effect, tags and outside-budget switch apply to the
   whole record. This is the owner's call to reverse: counting the gross pay as income and the
   deductions as spending would change Home's and Summary's income totals.

7. **Saving.** `save_record` takes `legs`: absent keeps the record's legs, an empty list removes
   them, and a list replaces them all. The record and its legs are written in one SQLite
   transaction, and the checks above run on the legs the record will have after the save,
   so a kind change or an edit from another sheet cannot leave a salary on a spending record.
   Deleting the record deletes its legs (`ON DELETE CASCADE`). Every `RecordItem` the app reads
   carries `legs`, so the JSON backup keeps them.

8. **What the person sees.**
   - **The Salary form** opens from a **Payslip** button on the record sheet's Income tab, in
     the place the spending tab shows its not-in-budget switch, and from any salary record. Its
     one focal point is the net pay: a large figure over one bar of the gross pay, drawn from
     zero, with the net pay and each deduction as segments sized to their share. Below are
     the gross pay, each deduction (each row keyed by its segment's colour and its word),
     **Add a deduction** for another `other-deduction`, the wallet the net lands in, the note,
     and Save. An amount someone typed on the Income tab becomes the gross pay. A new form starts
     with the newest salary record's gross pay, deductions and wallet, with the gross pay
     selected so typing replaces it, because a payslip is usually the same as last month's.
     Save is refused, with the reason, when the deductions reach the gross pay.
   - **Home** shows a salary as one income row of the net pay with a **Salary** badge.
   - **A split** shows as one row of its wallet effect with a **Split · N parts** badge, where
     N counts the main category and the parts. It opens read-only. **Settings → Advanced →
     Edit split transactions** (off by default, kept in `app_settings` as
     `edit_split_transactions`) opens it in the record sheet with its parts editable, and adds
     **Split** to the record sheet of any spending or income record that can be split. The
     parts editor keeps the sum by making the main category's part the rest, shown as it
     changes.

## Consequences

- No existing row, total or export changes: a database without salary or split records reads
  exactly as before.
- The record's own columns still describe the wallet side completely, so wallet balances, the
  balance check and Home's day totals need no change.
- The sync mapper (#1355) maps a record with legs to `ledger.transaction.legs` with the table in
  decision 3, and a received transaction back to a record and its legs.
- A recurring salary is not built: recurring rules carry no legs. The newest salary prefilling
  the form covers the monthly entry until a person asks for more.
