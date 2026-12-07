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
  It is a transfer from Outside into the card, waiting for the person to name the bank.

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
carries `payee_marks`, the lowercase receiver names that a bank slip paying this card's bill prints
(section 7). `Issuer::account_id` is replaced by `Issuer::card_account_id`, which returns the card
id from this table and is never `None`.

`is_wallet_kind` gains `card`, so `build_wallets`, `wallet_account`, `reconcile_balance`,
`remove_wallet` and Add wallet see card wallets. A new `is_card_kind` marks them. Own-account
learning (ADR 0018) never targets a card: `is_known_wallet` in `commands.rs` returns false for
`card`. The slip-scanning bank list in Settings and the default wallet for a new record
(`defaultWallet.ts`) leave cards out.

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

- the **computed value** is the slot's signed balance carried forward, as for any wallet;
- `actual_satang` is the signed balance. A negative value is accepted only on a card wallet; any
  other wallet still refuses it with `negative_balance`;
- the sheet asks for the **amount owed** (0 or more) and sends `−owed`. A credit balance cannot be
  typed in this version; it can only be computed;
- the first check writes the anchor only and enables the card, as for a wallet;
- a difference is resolved with the same options and the same rules as a wallet. When the person
  owes more than computed, the default is spending (a missed purchase, a fee, interest). When they
  owe less, the default is a **transfer from a bank** (a bill payment that was never recorded),
  with the bank from `reconcile_guess`, which already learns the usual transfer counterpart of an
  account. Income (a refund) is offered too, with `counts_as_income = 0` preset.

The balance session (#1342) walks card wallets with a known balance like any other wallet, asking
for the amount owed.

### 6. The statement importer files lines on the card

`import_statement_text` files every line on `issuer.card_account_id()` and sets the card wallet's
`enabled = 1` in the same transaction. There is no queue and no card to create, because every
issuer's card wallet is seeded. Each line becomes:

| Line | Record |
|---|---|
| a debit | spending on the card; category from `classify_local`, `needs_review` when none (unchanged) |
| a payment (`payment…`, `ชำระ…`) | matched against a bill payment first (below); otherwise a payment placeholder |
| any other credit (refund, cashback, `CR`, an amount in brackets) | income on the card, `counts_as_income = 0`, no category |

`looks_like_payment` splits into `is_payment_line` (the `payment` and `ชำระ` prefixes) and the
other credit prefixes.

**A payment line never counts twice.** The bank side of a bill payment is usually already in
OpenJot, from a slip or typed by hand. A payment line of amount `A` posted on day `d` is matched,
in this order, to the oldest record `B` not already matched in this import with:

1. a transfer whose `to_account_id` is this card, `amount_satang = A`, `local_date` within
   `d − 5 … d + 5` days, and `source != 'pdf_statement'`. The line is a duplicate and is not
   written.
2. Else, an unreviewed slip record (`source` starting with `slip`, `is_reviewed = 0`) of kind
   `spending`, amount `A`, within the same window, whose payee matches this card's `payee_marks`.
   `B` becomes a bill payment: `kind = 'transfer'`, `to_account_id` = the card, `to_pocket_id` and
   `category_id` cleared. The line is not written. This follows ADR 0018's rule that an
   unreviewed slip record may be rewritten.
3. Else the line is written as a **payment placeholder**: a transfer with `account_id = NULL`,
   `to_account_id` = the card, `parse_status = 'needs_review'` and `is_reviewed = 0`. The card's
   balance is right at once; the person names the bank when they review it.

**Hand-typed card spending.** A debit line of amount `A` posted on day `d` is a duplicate of the
oldest record `R` not already matched in this import with `R.account_id` = this card,
`kind = 'spending'`, `amount_satang = A`, `local_date` within `d − 3 … d`, and
`source != 'pdf_statement'`. The payee is not compared: what people type rarely matches what the
statement prints. The line is not written and `R` is not changed. The existing duplicate checks
(the `stmt:` fingerprint, and `matching_records` on date, amount and payee) stay in front of this
one. Skipped lines are not stamped, so the same statement imported again pairs the same way and
writes nothing.

The statement's summary rows (previous balance, new balance, minimum payment) stay skipped. The
new balance is not turned into a check in this version.

### 7. A bank slip that pays a card bill

At slip import, a slip that is not incoming, whose receiver name matches the `payee_marks` of
**exactly one** card issuer, and whose card wallet is **already enabled**, is saved as a transfer
from the slip's wallet slot to that card, with no category. A card wallet that is not enabled keeps
today's behaviour (spending under Loans & cards). That spending is then the person's only record of
what the card cost them, and turning it into a transfer would hide it. A generic mark such as
`บัตรเครดิต` names no issuer and converts nothing.

When such a slip is imported, an unreviewed payment placeholder for the same card, amount `A`,
within 5 days of the slip's date, is deleted in the same transaction. The slip's transfer replaces
it, and a later import of the same statement matches the slip by rule 1 above.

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
     `counts_as_income = 0` and no category;
   - any other shape (a transfer the person pointed at a wallet): left alone.
4. `parse_status`, `is_reviewed` and `updated_at` are not changed. `add_category_confirmed` treats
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

- **Backup.** `export_backup_json` needs no new key. `accounts` carries the card wallets with
  `kind: "card"`, `balanceAnchors` carries their signed anchors (negative when owed), and
  `records` already carries `accountId` and `toAccountId`. `"app": "MooJot"` and `"version": 1`
  stay. A restore, when one lands, reads a card anchor as a signed balance.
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
- **Use the statement's new balance as a check.** Deferred. The parser reads neither the closing
  date nor the new balance reliably, and an anchor on the closing date would interact with lines
  imported later under ADR 0009's same-day limit.
