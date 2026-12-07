---
status: accepted
date: 2026-12-07
---

# A credit card is a wallet with a negative balance

[ADR 0009](0009-wallet-balances-count-forward-from-a-balance-check.md) left card statement lines
(`source = 'pdf_statement'`) out of every wallet balance "until cards are modelled". The statement
importer files each line on the issuer's bank (`Issuer::account_id` in `statement.rs`: KTC on
Krungthai, AEON on no account). So the amount owed on a card has nowhere to go, and the balance
round trip in journey J3 records nothing for a card. On 2026-12-07 the owner decided to add credit
card accounts (#1345, which takes over item 1 of #1133):

- a card is a liability, and its amount owed is subtracted from total assets;
- card spending, typed or from a statement, raises the amount owed and does not touch a bank;
- paying the bill from a bank is a transfer from the bank to the card, never spending;
- a card's balance check works like a wallet's, and joins the balance session (#1342);
- KTC, AEON and the other statement issuers get registry entries, and the importer files lines on
  the card;
- existing statement lines filed on a bank are migrated.

This ADR models a card. The edge cases and the build plan are in
[docs/design/credit-cards.md](../design/credit-cards.md).

## Terms

- **Card wallet**: a Wallet whose `accounts.kind` is `card`. It stands for one issuer's credit
  card account.
- **Amount owed**: what the person owes on a card. It is the card wallet's balance with its sign
  flipped: `owed = −balance`.
- **In credit**: a card whose balance is above 0, for example after a refund larger than what
  was owed.
- **Bill payment**: a transfer from another wallet into a card wallet.
- **Payment placeholder**: a statement's "payment received" line that matched no bill payment.
  It is a transfer from Outside into the card, unreviewed until the person names the bank.
- **Check adjustment**: the spending, income or transfer record a balance check writes to explain
  a difference. From this ADR it carries `adjusts_since`, the start of the window it explains
  (section 5).
- **Record claim**: a row saying that an existing record stands for one statement line or one
  slip, so that line or slip is not written again (section 6).
- **Kept anchor**: an anchor the engine writes to keep a slot at a balance it already showed,
  marked `kept = 1`. It moves neither "last checked", nor the start of a later check's window,
  nor the day from which records count (section 5).

## Decision

### 1. A card wallet is a signed slot, counted by ADR 0009's rule unchanged

A card wallet's balance is **negative when money is owed**. Its anchors store the signed balance:
owing 12,450 ฿ is an anchor of `−1_245_000` satang. Every record then moves a card slot exactly as
ADR 0009 and ADR 0017 say, with no new arithmetic in `balance_forward`:

| Record | On the card | Effect on the amount owed |
|---|---|---|
| spending, `account_id` = card | subtracts | raises it |
| income, `account_id` = card (a refund) | adds | lowers it |
| transfer bank → card (a bill payment) | adds | lowers it; the bank drops by the same amount |
| transfer card → wallet (a cash advance) | subtracts | raises it; the wallet rises |
| transfer card → card (a balance transfer) | moves between them | |
| buy, paid from the card (ADR 0017) | subtracts | raises it; the holding gains units |

All of these are allowed. Spending stays spending in every total, whichever wallet paid it. A
bill payment is a transfer, so it is never spending; that is what stops card spending from being
counted twice. Debts (ADR 0013, ADR 0015) and the outside-the-budget mark (ADR 0019) work on a card
record unchanged. A recurring rule may use a card.

A card wallet has **one slot**, its main slot. `create_pocket` on a card refuses with
`card_no_pockets`. A card holds no investments: `add_holding`, and `buy_holding` describing a new
holding, refuse with `card_no_holdings` when the holding's Wallet is a card. Paying for a buy
*from* a card is allowed (the table above). Several cards from one issuer share one card wallet in this version (see
Considered options).

### 2. The registry: one card wallet per statement issuer

A new registry `ALL_CARD_ISSUERS` in `src-tauri/src/cards.rs`, built like `invest_apps.rs`, lists
one entry for each `statement::Issuer`. `seed_defaults` seeds each as an `accounts` row with
`kind = 'card'`, `bank_code = NULL` and `enabled = 0`, like the investment apps. `ALL_BANKS` does
not change: card issuers have no slip album and no BOT code.

| Account id | Statement issuer | `name_en` | `name_th` |
|---|---|---|---|
| `card_kbank` | `kbank` | KBank credit card | บัตรเครดิตกสิกรไทย |
| `card_scb` | `scb` | CardX (SCB) | บัตรเครดิตคาร์ดเอ็กซ์ |
| `card_ktc` | `ktc` | KTC | เคทีซี |
| `card_krungsri` | `krungsri` | Krungsri credit card | บัตรเครดิตกรุงศรี |
| `card_bbl` | `bbl` | Bangkok Bank credit card | บัตรเครดิตกรุงเทพ |
| `card_ttb` | `ttb` | ttb credit card | บัตรเครดิตทีทีบี |
| `card_uob` | `uob` | UOB credit card | บัตรเครดิตยูโอบี |
| `card_aeon` | `aeon` | AEON | อิออน |

A bank issuer's card takes the bank's registry colour and badge. KTC and AEON take a generic card
badge on their brand colour until their icons are drawn (ADR 0011's pipeline). Each entry also
carries `payee_marks`, the receiver names that a bank slip paying this card's bill prints
(section 7). An ASCII mark matches only on word boundaries (`ktc` matches `KTC PAYMENT`, not
`BKTC`); a Thai mark matches as a substring, so it must be a whole company or product name
(`อิออน ธนสินทรัพย์`, never the bare brand `อิออน`). `Issuer::account_id` is replaced by `Issuer::card_account_id`, which returns the card
id from this table and is never `None`.

`is_wallet_kind` gains `card`, so `build_wallets`, `wallet_account`, `reconcile_balance`,
`remove_wallet` and Add wallet see card wallets. A new `is_card_kind` marks them. Own-account
learning (ADR 0018) never targets a card, through either of its two doors:

- `is_known_wallet` (`commands.rs:1588`) returns false for `card`, so a slip import never learns
  digits against a card;
- `teach_own_account` (`wallet.rs:765`) returns `Ok(())` at once when its `account_id` is a card.
  `upsert_record_inner` calls it directly (`db.rs:1703`) when an edit points a slip's transfer at
  a new destination, without asking `is_known_wallet`, so the first guard alone would let a hand
  edit teach a card the slip's receiver digits.

Both guards ship in card PR 1, the PR that adds `is_card_kind`.

The slip-scanning bank list in Settings, the default wallet for a new record
(`defaultWallet.ts`) and the new-holding wallet list (`HoldingPicker.svelte`) leave cards out.

### 3. Which statement records move a balance

ADR 0009's exclusion is narrowed. A `pdf_statement` record moves slots **only when at least one of
its two sides (`account_id`, `to_account_id`) is a card wallet**; then it moves both sides like any
record. A statement record with no card on either side moves nothing, as today. So:

- every line the importer writes after this change counts on its card;
- a payment placeholder the person completes ("from KBank") moves KBank and the card;
- an old line the person moved to another wallet by hand, which never moved a balance, still does
  not.

`movements_for_account` and the activity query in `build_wallets` apply this with
`source != 'pdf_statement' OR EXISTS (SELECT 1 FROM accounts a WHERE a.kind = 'card' AND a.id IN
(records.account_id, records.to_account_id))`.

### 4. Totals

For the listed (enabled, active) wallets, with an unknown balance counted as nothing, as today:

```
total_assets_satang = Σ known balances of every listed wallet, card wallets included
owed_satang         = − Σ known balances of the listed card wallets
invested_satang     = Σ known holding values                              (unchanged)
cash                = total_assets_satang + owed_satang − invested_satang
```

`WalletsPayload` gains `owed_satang` (`owedSatang`). It is positive when money is owed, and
negative when the cards are in credit overall. The Wallet tab's headline keeps its label, Total
assets, and now shows assets minus what is owed. Under it, a line **Owed on cards −12,450 ฿**
appears when `owed_satang ≠ 0`. The cash and investments split uses the `cash` formula above.
Home shows no total today and does not change.

A card with no check has an unknown balance: it is left out of both totals and counts in
`unset_count`, like any unchecked wallet. A card in credit adds to the total. Card wallets sort with
the others by balance, so a card that owes money sits below every wallet with money in it.

### 5. A balance check on a card

The check is ADR 0009's `reconcile_balance`, on the card's main slot:

- the **computed value** and `actual_satang` are the slot's signed balance. A negative
  `actual_satang` is accepted only on a card wallet; any other wallet still refuses it with
  `negative_balance`. Paybacks (ADR 0015) are refused on a card with `invalid_payback`;
- the sheet's field is the **amount owed**, `owed = −balance`. It opens on `−computed`, so an
  untouched check confirms the computed balance, and it may go below 0 (typed `−200`) for a card
  in credit. The sheet sends `actual = −owed`, unclamped. Every gate that refuses a negative today
  lets it through on a card: the clamp, the sheet's save condition and the pad's check key
  (credit-cards.md, "Check sheet"). Paste and the clipboard chip still read only a positive amount
  owed;
- the first check writes the anchor only and enables the card, as for a wallet;
- a difference is resolved with the same options and rules as a wallet. Owing more defaults to
  spending (a missed purchase, a fee, interest); owing less defaults to a **transfer from a bank**
  (an unrecorded bill payment), with the bank from `reconcile_guess`. Income, labelled Refund, is
  offered with `counts_as_income = 0` preset.

**A check adjustment is not counted twice.** `reconcile_balance` stores a date in the
adjustment's `adjusts_since` (new nullable column on `records`, on every wallet): the
`local_date` of the slot's latest **checked** anchor (not a kept one, below) dated **before** the
check's day. The adjustment explains the window `(adjusts_since, local_date]`. Anchors keep their
history (`balance_anchors`, `db.rs:495`), so a second check on the same day skips the first check's
anchor and carries the earlier date forward; it never gets the empty window `(today, today]`.
A slot whose only earlier anchor is from the same day (a first check, corrected the same day)
gets the check's own day: an empty window, so that adjustment never shrinks.

When a statement import writes card debit lines dated in the window of a spending check
adjustment on that card, the adjustment shrinks and is deleted at 0: the statement has named the
purchases the check could only guess at. A credit line in the window of a transfer check
adjustment into the card is absorbed by it (section 6, rule 1). Neither change moves the card's
balance: the anchor already covers the adjustment and every line dated before the check's day (a
line dated on that day is ADR 0009's known same-day limit).

**Each line's amount is used once.** Two checks on one day give two adjustments with the same
window, so one line can fall in both. Wherever this ADR lets an amount land on check adjustments
whose window holds its date (a debit shrinking spending adjustments, a credit absorbed by transfer
adjustments in section 6, a slip in section 7), the amount is spread over the covering
adjustments **oldest first** (by `created_at`), each taking at most the room it has left, and each
part is a claim of that amount on that adjustment (`record_claims`, section 6). A spending
adjustment's room is its current amount, and it shrinks by its part; a transfer adjustment's room
is its amount less its claims of the same kind (`stmt:` for a line, `slip:` for a slip), and its
amount does not change. An adjustment with debt links is passed over. Only the part no adjustment
takes is written. So the parts of one line never add up to more than the line. Example: a morning
check owes 3,000 more, an evening check owes 500 more, and the statement names 1,000 of purchases
dated before that day. The morning adjustment shrinks to 2,000 and the evening one stays 500.

**A line shrinks an adjustment at most once.** The shrink claim stays on the adjustment, so a
re-import finds the line's fingerprint there (section 6, rule 1) and neither writes it nor shrinks
anything again, even after the person deleted the line the import wrote. A line comes back on a
re-import only when every adjustment it shrank is gone too, and then nothing is left to shrink.

**A purchase typed after the check.** A card purchase typed after the check but dated in its
window does not move the card (the anchor covers it), yet the month's spending counts it beside
the adjustment that already guessed at it. When a debit line is absorbed by such a record (created
after the adjustment), or exact-matched by one (section 6, rule 2), the line's amount also shrinks
the covering adjustments, as a written line would.

**Kept anchors.** Two rules write an anchor the person did not type, to keep a slot at a balance
it already showed: section 6's placeholder rule, and ADR 0021's counterpart re-anchor. Each is
saved with `balance_anchors.kept = 1` (new column, default 0, added the way `init_db` adds
columns, `db.rs:453`). A slot's balance counts forward from its latest anchor of either kind, as
ADR 0009 says. `checked_at` (`slot_balance`, `wallet.rs:351-362`) and `adjusts_since` read only
anchors with `kept = 0`, so the card's "last checked" stays the person's check, and a later
check's window still starts at that check. Section 6's kept anchor also keeps the latest anchor's
`local_date`, so the day from which records count does not move: a card record dated after the
person's check still moves the card, even when it is entered after the kept anchor.

**A record with debt links is never shrunk or deleted.** When `has_debt_links` (`debts.rs:621`) is
true for an adjustment, it stays whole. Deleting it would delete its debts, because
`debts.record_id` is `ON DELETE CASCADE` (`debts.rs:167`), and shrinking it below its debts would
leave a debt larger than the money it came from. The statement's lines are still written, so the
month's spending counts that window twice until the person edits the adjustment. Accepted: a debt
on a check adjustment is rare, and losing a debt silently is worse. The same rule holds for every
record this ADR rewrites, absorbs or deletes (sections 6 and 7), and a debt-linked record never
absorbs a line through the credit rules. The one exception is a claim: a debt-linked record may be
claimed by an exact match (section 6, duplicate rule 2) or a debit match (section 6, debit lines),
because a claim changes nothing on the record.

The balance session (#1342, ADR 0021) walks every listed card wallet, a card with no balance
included, **before** the other wallets, so a bill payment explained on a card moves a bank before
that bank is checked.

### 6. The statement importer files lines on the card

`import_statement_text` files every line on `issuer.card_account_id()` and sets the card wallet's
`enabled = 1` in the same transaction. Every issuer's card wallet is seeded, so there is no queue.

**Record claims.** A new table records which statement line or slip an existing record stands
for:

```sql
CREATE TABLE IF NOT EXISTS record_claims (
    claim_key TEXT NOT NULL,         -- 'stmt:<fingerprint>' or 'slip:<slips.id>'
    record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    amount_satang INTEGER NOT NULL,  -- the part of the line or slip this record took
    PRIMARY KEY (claim_key, record_id)
);
```

A record is **claimed by a statement** when it has a `stmt:` claim, or when its note holds a
`stmt:` fingerprint (a line the importer wrote itself, `statement.rs:561`). A table, not a
single `records.stmt_fingerprint` column, because one transfer check adjustment may stand for
several payment lines (rule 1 below: a bill paid in two parts), and each line's fingerprint must
be found again on a re-import. Limiting an adjustment to one line was rejected: the second part
would become a placeholder, and completing it would move the bank a second time. The key pairs
the claim with its record, because one line can be spread over two covering adjustments
(section 5); the parts of one line or slip spread over covering adjustments never add up to more
than the line or the slip. A record that takes a whole line (an exact match or an absorbed line)
holds a claim of the full amount, and a debit taken by a purchase typed after the check also
shrinks the covering adjustments (section 5), so that line's `claim_key` may sum to up to twice
the line. With
`ON DELETE CASCADE`, a record the person deletes releases its claims. The next import writes a
released line again, which is right (the person said that record was wrong), unless another
record still holds a claim of that line (section 5: a line shrinks an adjustment at most once).

**Duplicates first.** Each line, in the statement's order:

1. **Fingerprint.** Its `stmt:` fingerprint is in a record's note (today's `fingerprint_exists`,
   `statement.rs:617`) or is a `claim_key`: a duplicate, nothing written. So a re-import writes
   nothing.
2. **Exact match.** Else the oldest record that is not claimed by a statement, has this card on
   either side, the line's `local_date`, `amount_satang` and `payee_normalized`,
   `adjusts_since IS NULL`, and moves the card the line's way (a debit takes spending or a buy
   paid from the card; a credit takes income on the card or a transfer into it) gets the line's
   `stmt:` claim and counts in `duplicates`. A record with debt links may be claimed here, since a
   claim changes nothing on it (section 5). Each exact match uses up one record. A debit matched
   by a record created after a covering spending check adjustment also shrinks the covering
   adjustments (section 5). Today's
   `matching_records` (`statement.rs:627`) only counts such records against the line's occurrence
   number `nth` (`statement.rs:539`, compared at `:543`) and marks nothing, so a record skipped that way could absorb
   a second line through the debit rule below. `nth` stays in the fingerprint only.
3. Else the credit or debit rules below.

Example: "Starbucks 150" typed on the 5th, and the statement prints Starbucks 150 on the 5th and
on the 6th. The line of the 5th claims the typed record. The line of the 6th finds no unclaimed
record and is written. The card owes 300, not 150.

**Credit lines.** `looks_like_payment` still decides which lines are credits; a new
`is_payment_line` marks the subset with the `payment` and `ชำระ` prefixes. Every credit line runs
the two match rules, payment lines first. A credit line of amount `A` posted on day `d` is
absorbed (it gets a `stmt:` claim of `A` on `B`) by the oldest record `B` with no debt links
(ADR 0013) that:

1. is a transfer into this card from a wallet, not claimed by a statement, `amount_satang = A`,
   `local_date` within `d ± 5` days, `source != 'pdf_statement'`. `B` is not changed beyond its
   claim. Else, when transfer check adjustments into this card have windows
   `(adjusts_since, local_date]` that hold `d` and room left, `A` is spread over them oldest first
   (section 5), each part a `stmt:` claim. That is the only case in which a record that already
   holds a claim takes another line, and its amount does not change;
2. else, when no adjustment took any part of the line, is an unreviewed slip record of kind
   `spending`, not claimed by a statement, amount `A`, within `d ± 5` days, whose payee matches
   this card's `payee_marks`. `B` becomes a bill payment: `kind = 'transfer'`, `to_account_id` =
   the card, `to_pocket_id` and `category_id` cleared (ADR 0018's rule that an unreviewed slip
   record may be rewritten). The importer rewrites `B` with a direct `UPDATE`, as it writes every
   line today (`statement.rs:564-585`), never through `upsert_record`, so no save hook runs.

**The rest of a spread line.** When adjustments took part of a credit line, the rest `R` first
looks for the oldest transfer into this card from a wallet, not claimed by a statement, with no
debt links, `amount_satang = R`, `local_date` within `d ± 5` days and
`source != 'pdf_statement'`. That record gets a `stmt:` claim of `R`, is not changed beyond it,
and nothing is written for the rest. This is the transfer a slip writes for its own rest
(section 7, rule 2). Example: a card check finds 5,000 less owed, explained as a transfer from
KBank. The 6,000 KBank slip claims 5,000 on the adjustment and writes a 1,000 transfer. The
statement's 6,000 payment line then claims 5,000 of the adjustment's `stmt:` room and the 1,000
transfer. No placeholder is written, so KBank drops 6,000 in all and the card is credited once.

An unmatched payment line, or the part of one that nothing took, is written as a **payment
placeholder** of that amount: a transfer with `account_id = NULL`, `to_account_id` = the card,
`parse_status = 'needs_review'`, `is_reviewed = 0`, the line's fingerprint in its note. Any other
unmatched credit (refund, cashback, `CR`, brackets), or its rest, is income on the card with
`counts_as_income = 0` and no category.

**Debit lines.** A debit is absorbed (it gets a `stmt:` claim) by the oldest record `R` that is not
claimed by a statement, with `R.account_id` = this card, `kind = 'spending'`, `amount_satang = A`,
`local_date` within `d − 3 … d`, `source != 'pdf_statement'` and `adjusts_since IS NULL`; the
payee is not compared, and `R` may have debt links, since the claim changes nothing on it.
Otherwise it is written as spending on the card, category from `classify_local`, `needs_review`
when none. Each written debit, and each debit absorbed by, or exact-matched to, a record
created after a covering spending check adjustment, then shrinks the
covering adjustments (section 5).

**A bill payment recorded after the import.** Three paths can put a second credit on a card beside
an unreviewed placeholder for the same payment. Each one deletes, in its own transaction, the
oldest unreviewed placeholder for that card with the same amount and no debt links, through one
helper, `replace_placeholder` in `cards.rs`. Each path deletes at most one placeholder per record:

- **A save from the record sheet** that makes a record a transfer into a card it was not before,
  with a wallet as its source: a new transfer typed by hand, and an edit that turns an existing
  record (a slip's spending, a typed purchase) into a transfer into the card or points a transfer
  at the card. The rule lives on the `save_record` command's path only (`commands.rs:175-178`):
  a new `db::save_typed_record` opens the transaction, reads the stored `kind` and
  `to_account_id` (as `db.rs:1598-1605` already reads the destination before
  `teach_own_account`, `db.rs:1689-1710`), calls `upsert_record_inner`, then the helper.
  `upsert_record` (`db.rs:1458-1471`) never deletes a placeholder, because every engine write
  saves through it too: the check adjustment (`wallet.rs:1722`), a buy (`holdings.rs:1071`,
  `:1091`), a pocket's removal (`wallet.rs:1361`) and a debt payment (`debts.rs:989`). The
  placeholder must be dated within 5 days of the record, and the record must not be dated after
  today: a future transfer is a plan, and the statement prints only what was paid. The
  placeholder itself is never the record saved: completing it ("from KBank") only sets its
  `account_id`, and it was already a transfer into the card.
- **A balance check on a wallet that is not a card, explained as a transfer into a card** (the
  bank is lower, and the person says the money went to the card). `reconcile_balance` calls the
  helper for a placeholder dated in the check's window `(adjusts_since, local_date]`. Its own
  adjustment is saved through `upsert_record`, so this check deletes one placeholder, never two.
- **A due recurring transfer into a card** from a wallet (an automatic card payment).
  `post_due_recurring` (`db.rs:1874`) inserts each record directly, not through `upsert_record`,
  so it calls the helper itself for each posted transfer into a card, within 5 days. Without it
  a statement imported before the rule's due day leaves a placeholder that the posting then
  credits again.

A card's own check deletes nothing: its computed balance already includes every placeholder
dated before the check, so the difference it explains is a different payment.

**The card keeps the balance it showed.** A placeholder dated before the card's latest check is
already inside that check (`counts_from`, `wallet.rs:198-212`), so deleting it moves nothing,
while the record that replaces it may still count: a bank check's adjustment is dated today. The
card would then be credited twice. So `replace_placeholder` looks only at two records, the
placeholder `P` and the saved record `R`, both of amount `A`, and asks of each whether it counts
from the card's latest anchor (`counts_from`, `wallet.rs:198-212`). It never compares the card's
balance before and after the save, because that would also count the edited record's old shape (a
purchase turned into the payment) and cancel the kept anchor against it. When only `R` counts, it
writes a kept anchor (section 5) at the latest anchor's balance less `A`. When only `P` counts, the
kept anchor is at the latest anchor's balance plus `A`. When both or neither count, no anchor is
written, and the edited record's old shape counts normally. The kept anchor is dated with the
latest anchor's `local_date`, `set_at` 1 ms after the latest anchor's (`latest_anchor` picks the
greatest `set_at`, `wallet.rs:301-309`). Every record that counted from the latest anchor still
counts from the kept one, so the card shows its balance from before the save (for an edit, less
only the edited record's old effect), and a record dated
after the latest anchor that is entered later still moves the card. An anchor dated today would
not: a card purchase dated between the check and today, imported later, would count from neither
anchor, and the next card check would book it again as spending. A save writes at most one such
anchor on a card. When ADR 0021's counterpart re-anchor applies to the same save (the card was
confirmed earlier in the session), both rules keep the card at its balance before the transfer,
and one anchor is written, by this rule. Example: a placeholder of 5,000 dated the 10th, a card
check on the 12th owing 7,000, then on the 15th a KBank check 5,000 lower explained as a transfer
to the card. The placeholder is deleted, KBank drops 5,000, and the kept anchor is dated the 12th
at −12,000, so the card still shows 7,000 owed. A statement imported on the 20th with a 1,000
purchase dated the 14th then shows 8,000 owed, and the next card check finds no difference.

The statement's summary rows stay skipped, and the new balance is not turned into a check.

### 7. A bank slip that pays a card bill

At slip import, a slip that is not incoming, whose receiver name matches the `payee_marks` of
**exactly one** card issuer, and whose card wallet is **already enabled**, is saved as a transfer
from the slip's wallet slot to that card, with no category. A card wallet that is not enabled keeps
today's behaviour (spending under Loans & cards): that spending is the person's only record of what
the card cost them. A generic mark such as `บัตรเครดิต` names no issuer and converts nothing.

Before writing that transfer (amount `A`, slip date `d`, card `C`, slip wallet `W`):

1. a **completed** placeholder for `C` from `W` (`source = 'pdf_statement'`, `account_id = W`),
   amount `A`, within `d ± 5` days, that **no `slips` row points at yet** (`slips.record_id`,
   `db.rs:377`), is the same payment: the slip's `slips` row points at that record and no new
   record is written. A placeholder a slip already points at stands for that slip's payment, so a
   second slip of the same amount (the next month's bill, or a bill paid in two equal parts) goes
   on to the next rules and is written as its own transfer;
2. else, when **transfer check adjustments into `C` from `W`** (a card check that found the card
   owing less, or a check of `W` that found it lower, each explained as a transfer between `W`
   and `C`) have windows `(adjusts_since, local_date]` that hold `d` and `slip:` room left (a claim
   whose `slips` row is gone holds no room), they
   are the payment the checks could only guess at. `A` is spread over them oldest first
   (section 5), each part a `slip:<slips.id>` claim (section 6). Only the rest, if any, is written,
   as the slip's transfer of that amount. The slip's `slips` row points at that transfer, or at
   the oldest adjustment it claimed when nothing is written. Without this rule the adjustment has
   already moved `W`, and the slip's transfer would move it again. Slip claims and statement
   claims are counted apart, because a slip and a payment line can be the same payment: both may
   land on one adjustment;
3. then, for the amount still to write (`A`, or the rest after rule 2), an **unreviewed**
   placeholder for `C` of that amount, within `d ± 5` days, with no debt links, is deleted through
   `replace_placeholder` (section 6) in the same transaction, and the slip's transfer replaces it.
   The rest matters: a payment line spread over a 5,000 adjustment leaves a 1,000 placeholder, and
   the slip of 6,000 then claims the same 5,000 and replaces that placeholder with its 1,000
   transfer. The card keeps the balance it showed, so a placeholder the card's check already
   counted is not credited again.

**The slip re-parse never undoes a card transfer.** `run_reparse_slips_inner` runs after every
import and rewrites unreviewed slip records. It now passes over any record whose `to_account_id`
is a card wallet, as it passes over a record with debt links, and it never makes a card transfer
itself: only this section's import and section 6's rule 2 do. This guard ships in the same pull
request as rule 2, the first code that writes such a transfer.

### 8. Migrating statement lines already filed on a bank

`migrate_statement_lines_to_cards` runs in `init_db` after `seed_defaults` (the card accounts must
exist first). It runs once: it returns at once when `app_settings` holds
`cards_migrated = '1'`, and writes that key when it commits. A person who later moves a line back
to a bank by hand keeps that choice. It is also idempotent on its own, because a moved record no
longer matches its `WHERE`.

In one transaction, for each record with `source = 'pdf_statement'`:

1. **Issuer.** From the note's label prefix, `<label> · stmt:` (KBank, SCB, KTC, Krungsri, BBL,
   ttb, UOB, AEON), which tells KTC apart from Krungthai. When the person edited the label away,
   from the account by the old map (`kbank`, `scb`, `bay`, `bbl`, `ttb`, `uob`; `ktb` maps to
   KTC). No issuer: leave the record alone.
2. **Only where the importer put it.** The record moves only while its `account_id` is still the
   issuer's old bank account or `NULL`. A line the person moved to another wallet stays where it
   is, and still moves no balance (section 3).
3. **Shape.**
   - spending, income, or a buy (`to_holding_id` set): `account_id` becomes the card and
     `pocket_id` `NULL`;
   - a transfer with `to_account_id` and `to_holding_id` both `NULL` (an old credit line): when
     `is_payment_line(payee_raw)`, it becomes a payment placeholder (`account_id = NULL`,
     `pocket_id = NULL`, `to_account_id` = the card); otherwise it becomes income on the card with
     `counts_as_income = 0` and no category. A placeholder dated within 35 days before the
     migration is set `parse_status = 'needs_review'`, `is_reviewed = 0`, so the person names the
     bank; an older one stays reviewed, because it predates any card check and moves no bank;
   - any other shape (a transfer the person pointed at a wallet): left alone.
4. Apart from those recent placeholders, `parse_status` and `is_reviewed` are not changed, and
   `updated_at` never is. `add_category_confirmed` treats
   `updated_at = created_at` as "untouched statement line", and a migrated line is still
   untouched.
5. Each card wallet that received at least one record is set `enabled = 1`. No anchor is written:
   the card shows "Set amount owed".

Bank slips that paid an old card bill are not rewritten. Old months keep the double count they
have today (the slip's spending and the statement's spending), no worse than before. The migration
fails safe: an error rolls back, is logged, does not write the key, and does not stop the app from
opening; the next start tries again. The repository's migrations carry no schema version number
(`init_db` runs idempotent functions on every start), so this one is guarded by its key instead of
a version bump. On an empty database it finds nothing and writes the key.

### 9. Backup and sync

- **Backup.** `accounts` carries the card wallets with `kind: "card"`, `balanceAnchors` carries
  their signed anchors (negative when owed), each with the key `kept`, and `records` already
  carries `accountId` and `toAccountId`. Each record gains the optional key `adjustsSince`, and the
  backup gains a top-level `recordClaims` array (`claimKey`, `recordId`, `amountSatang`). Card PR 1
  adds all three to `export_backup_json` (`commands.rs:1730`), in the same PR as the columns and
  the table, so no
  backup taken after the migration drops them. `"app": "MooJot"` and `"version": 1` stay. A
  restore, when one lands, reads a card anchor as a signed balance.
- **CSV export.** Unchanged: a card record is a row with the card's name as its account.
- **Sync.** `packages/core` has no OpenJot mapping today (no `openjot` or `moojot` reference in
  it), so nothing changes in this work. When the sync lands (root rule 4), a card wallet maps to a
  `traj` account of type `liability` (`packages/core/ledger/src/account.ts`) in THB. Its stated
  balance is the amount owed (`−balance`), the way the ledger states a liability. Spending on a
  card credits that liability, and a bill payment debits it from the bank's asset account. The
  sync ADR records the account path.

## Considered options

- **Store the amount owed as a positive number.** Rejected. Every rule in `balance_forward`, the
  totals and the reconcile difference would need a sign flip for cards, in Rust and in the Demo's
  TypeScript copy. With a signed balance, cards reuse ADR 0009 unchanged, and only the screen
  flips the sign.
- **A card as a pocket of its bank.** Rejected. A bank pocket's money is the bank's, and KTC and
  AEON have no bank in the registry. A bank wallet's total would then net its savings against its
  card.
- **One card wallet per card, picked by the last four digits (ADR 0018).** Deferred. The statement
  parser reads no card number today, and a second card from one issuer is rare enough to wait.
  When it comes, it is additive: the card number is learned into `own_bank_accounts` against the
  card wallet, and card pockets are allowed then.
- **Leave a statement's payment line out.** Rejected. A person who pays from a bank with no slip
  would see the card owing more than it does until the next check. The placeholder keeps the card
  right and asks for the bank.
- **Turn every card-bill slip into a transfer, enabling the card.** Rejected: for a person who does
  not track that card, it would hide the only record of what the card cost.
- **Detect payments only by the `payment…`/`ชำระ…` prefixes.** Rejected: a payment printed under
  another word would become a refund on the card while the bank's transfer of it also stands, so
  the card would gain it twice. Every credit line runs the match rules instead.
- **One `records.stmt_fingerprint` column instead of `record_claims`.** Rejected: a column holds
  one line, and one transfer check adjustment can stand for a bill paid in two lines, or for a
  payment line and its slip. Limiting an adjustment to one line would turn the second part into
  a placeholder whose completion moves the bank twice (section 6).
- **Let a statement purchase and a check adjustment both stand.** Rejected: the month's spending
  would count the guessed difference and the named purchases.
- **Shrink every covering adjustment by the full line.** Rejected: two checks on one day share a
  window, so one line would shrink both, and the month would lose spending the statement never
  named. Each line's amount is spread once, oldest first (section 5).
- **Leave the card alone when a replaced placeholder was inside its check.** Rejected: the record
  that replaces it can count on the card, which would then gain one payment twice. The card keeps
  the balance it showed through a kept anchor instead (section 6).
- **Delete a placeholder on every `upsert_record`.** Rejected: the check adjustment, a buy, a
  pocket's removal and a debt payment all save through it, so a check would delete a placeholder
  through the hook and a second one through its own rule. Only the record sheet's save, a bank
  check and a due recurring transfer replace one.
- **Use the statement's new balance as a check.** Deferred. The parser reads neither the closing
  date nor the new balance reliably, and an anchor on the closing date would interact with lines
  imported later under ADR 0009's same-day limit.
