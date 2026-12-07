# Credit cards: edge cases and build plan

The decisions are in [ADR 0020](../adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md).
This file holds what an implementer needs beside them: the starting payee marks, the screens the
model forces, every edge case with its decided behaviour, and the pull requests in order with the
tests each one adds. Issue #1345.

## Starting payee marks

`payee_marks` in `cards.rs`, matched case-insensitively as substrings of a slip's receiver name
(ADR 0020 section 7). They start from the card names already in `categorizer.rs`. A mark that two
issuers share would make a match ambiguous, so none is shared, and `บัตรเครดิต` alone is in none.

| Card | Marks |
|---|---|
| `card_kbank` | `kbank plustinum`, `kbank platinum`, `บัตรเครดิตกสิกร` |
| `card_scb` | `cardx`, `scb card` |
| `card_ktc` | `ktc`, `krungthai card`, `เคทีซี` |
| `card_krungsri` | `krungsri card`, `first choice`, `central the1` |
| `card_bbl` | `bbl card`, `bangkok bank card` |
| `card_ttb` | `ttb card` |
| `card_uob` | `uob card` |
| `card_aeon` | `aeon credit`, `aeon card`, `อิออน` |

A unit test fails when one mark matches two issuers.

## Screens (only what the model forces)

- **Add wallet** lists the card wallets in their own group, **Credit cards**, under the banks.
  Tapping one enables it and opens the check sheet asking for the amount owed. The bank grid no
  longer shows cards (`availableBanks` filters `kind === "card"` out).
- **Wallet tab row** of a card: the badge, the name, and the balance as a negative amount
  (`−12,450 ฿`) with the secondary label **Owed** (`ค้างชำระ`). A card in credit shows `+200 ฿`
  and **In credit** (`เครดิตคงเหลือ`). An unchecked card shows **Set amount owed**.
- **Header**: Total assets (now net of cards), the cash and investments split computed by
  `cash = total + owed − invested`, and the line **Owed on cards** (`ยอดค้างบัตรเครดิต`) with
  `−owedSatang` when it is not 0. The split moves out of `WalletView.svelte` into a tested module,
  `src/lib/walletTotals.ts` (`heroSplit(payload)`), added to `tests/unit/coverage-scope.test.mjs`.
- **Card sheet**: the footer's primary button is **Update amount owed**. The menu has **Pay the
  bill**, Add record and Remove wallet; no Add pocket and no Add holding. Pay the bill opens Add
  record on Transfers with To set to the card, From set to `reconcile_guess`'s counterpart (else
  the default wallet), and the amount prefilled with the amount owed and selected, so typing
  replaces it.
- **Check sheet** on a card: the field is labelled **Amount owed**, accepts 0 or more, and sends
  `−owed`. A lower amount owed defaults to "Transfer from" the guessed bank; a higher one defaults
  to spending. Income is labelled **Refund** on a card, with `countsAsIncome: false`.
- **Record pickers** list enabled card wallets with the other wallets. A record row on Home shows
  the card's name like any wallet.

New i18n keys in English and Thai: `creditCards`, `owed`, `inCredit`, `owedOnCards`,
`amountOwed`, `setAmountOwed`, `updateAmountOwed`, `payTheBill`, `refund`.

## Edge cases

| Case | Decided behaviour |
|---|---|
| A card with no check yet | Balance unknown: left out of Total assets and of `owedSatang`, counted in `unsetCount`, row shows Set amount owed. |
| A refund larger than what is owed | The balance goes above 0. The row shows In credit, and the amount adds to Total assets. |
| The person types a credit balance | Not possible in this version: the field takes 0 or more. A credit balance is only computed. |
| Closing a card | `remove_wallet` on a card refuses with `card_has_balance` while its balance is known and not 0, so a debt cannot be hidden from the total. At 0 or unknown it disables the card like any wallet; its records stay. Today's `wallet_has_scheduled` check applies too. |
| Two cards from one issuer | They share one card wallet in this version. Their lines and the amount owed add up. |
| A supplementary card on the same statement | Its lines are on the same statement, so they land on the same card wallet. |
| A card in a currency other than THB | Does not occur: Thai statements print foreign purchases in THB, and records stay `currency = 'THB'`. |
| A statement for a card wallet that is not enabled | The import enables it. Its balance stays unknown until the first check. |
| A statement line dated before the card's latest check | It does not count: the check already includes it (ADR 0009). |
| A statement line dated on the check's day, imported later | It counts, under ADR 0009's same-day known limit. A later check corrects it. |
| A hand-typed card purchase also on the statement | Matched by card, amount and a 3-day window (ADR 0020 section 6). The record stays; the line is not written. |
| Two equal purchases, one typed by hand | The first statement line matches the typed record; the second is written. A second import writes nothing. |
| A hand-typed purchase that the window wrongly matches to a different line of the same amount | The line is not written. The card's balance is still right; only the statement's payee for that line is lost. Accepted. |
| A payment line with no bank record | Written as a payment placeholder, `needs_review`, from Outside. The card balance is right; the bank is named on review. |
| A placeholder the person completes, then the bank slip arrives | The placeholder is reviewed, so the slip import does not delete it, and the payment counts twice on the card until the next check. Accepted: the person already recorded it. |
| A bank slip paying a card that is not enabled | Stays spending under Loans & cards, as today. |
| A card-bill slip naming two issuers' marks, or only `บัตรเครดิต` | Ambiguous: stays spending. |
| A cash advance | A transfer from the card to Cash or a bank. The fee is spending on the card. |
| Interest, annual fee, late fee lines | Debits: spending on the card. `classify_local` picks Loans & cards when it can, else `needs_review`. |
| An instalment plan (0% ผ่อน) | Each posted instalment is a debit line. The card app may show the whole remaining plan as owed. The person's check wins, and the difference is resolved like any other. |
| A buy paid by card | Allowed: the card owes more and the holding gains units (ADR 0017). |
| A debt on card spending | Allowed, unchanged (ADR 0013): the record stays on the card. |
| A pocket or a holding on a card | Refused: `card_no_pockets`, `card_no_holdings`. |
| Own-account digits on a slip that match a card | Never learned: `is_known_wallet` is false for cards. |
| An old line the person moved to another wallet before the migration | Left there by the migration, and it still moves no balance. |
| A line the person moves back to a bank after the migration | It stays there: the migration runs once. With no card on either side, it moves no balance. |
| Old card-bill slips recorded as spending | Not rewritten. Old months keep today's double count. |
| The Demo | The Demo's single `card` account is replaced by the eight seeded card wallets, disabled, with `card_ktc` enabled: an anchor owing 8,200 ฿, its three Demo purchases moved from `card` to `card_ktc`, and its statement record (`src/lib/demo/commands.ts`) on `card_ktc`. `src/lib/demo/wallet.ts` mirrors sections 1, 3, 4 and 5 of the ADR. |

## Build plan

Four pull requests, in this order. Each one keeps `main` correct on its own, but no OpenJot release
is tagged between PR 1 and PR 3, because PR 1 enables card wallets that only PR 3 draws properly.
Each Rust test is in the named module's `tests`; each TS test is a Node test under `tests/unit/`.
Every PR runs `cargo test --lib` and `bun run check` in `apps/openjot`, and proves its change on the
real artifact (root rule 14), as stated per PR.

### PR 1: the card engine and the migration (`feat(openjot): card wallets ...`)

Scope: `cards.rs` (new: the registry, `payee_marks`, `is_card_kind`), `db.rs` (seeding,
`migrate_statement_lines_to_cards`), `wallet.rs` (sections 1, 3, 4, 5 of the ADR; `is_wallet_kind`;
`owed_satang`; the reconcile sign rule; the pocket, holding and remove guards), `holdings.rs` (the
holding guard), `commands.rs` (`is_known_wallet`), `statement.rs` (only `Issuer::card_account_id`,
so the importer and migration share one map), `src/lib/types.ts` (`owedSatang`),
`src/lib/walletTotals.ts` (new, `heroSplit`), `WalletView.svelte` (use `heroSplit`, filter cards out
of the bank grid), `defaultWallet.ts`, `SettingsView.svelte` (leave cards out of the slip bank list).

Rust tests:

- `cards::tests::registry_has_one_card_per_statement_issuer`
- `cards::tests::no_payee_mark_matches_two_issuers`
- `db::tests::card_wallets_are_seeded_disabled_with_kind_card`
- `wallet::tests::card_spending_raises_the_amount_owed`
- `wallet::tests::a_card_refund_lowers_the_amount_owed`
- `wallet::tests::a_bill_payment_moves_the_bank_and_the_card_and_keeps_the_total`
- `wallet::tests::a_cash_advance_raises_the_amount_owed_and_the_wallet`
- `wallet::tests::a_buy_paid_by_card_raises_the_amount_owed`
- `wallet::tests::statement_lines_count_on_a_card_and_not_on_a_bank` (keep `card_statement_lines_do_not_move_a_bank_wallet` as is)
- `wallet::tests::a_completed_payment_placeholder_moves_its_bank`
- `wallet::tests::total_assets_subtracts_what_is_owed_on_cards`
- `wallet::tests::an_unchecked_card_is_unset_and_left_out_of_the_totals`
- `wallet::tests::a_card_in_credit_adds_to_the_total`
- `wallet::tests::reconcile_accepts_a_negative_balance_only_on_a_card`
- `wallet::tests::reconcile_on_a_card_resolves_a_lower_amount_owed_as_a_transfer_from_a_bank`
- `wallet::tests::a_card_refuses_pockets_and_holdings`
- `wallet::tests::removing_a_card_that_owes_money_is_refused`
- `wallet::tests::cards_appear_in_add_wallet` (replaces the `available_accounts` card assertion in the existing test)
- `commands::tests::a_slip_never_teaches_an_account_number_to_a_card`
- `db::tests::migration_moves_ktc_lines_from_krungthai_to_the_ktc_card`
- `db::tests::migration_moves_aeon_lines_from_no_account_to_the_aeon_card`
- `db::tests::migration_turns_old_credit_lines_into_placeholders_and_refunds`
- `db::tests::migration_moves_a_statement_buy_onto_the_card`
- `db::tests::migration_leaves_lines_the_person_moved_elsewhere`
- `db::tests::migration_keeps_parse_status_is_reviewed_and_updated_at`
- `db::tests::migration_enables_only_cards_that_received_lines`
- `db::tests::migration_runs_once_and_is_a_no_op_on_an_empty_database` (run `init_db` twice; move a line back by hand between runs and check it stays)

TS tests: `wallet-totals.test.mjs` (`heroSplit` with no card, with a card owing, with a card in
credit, with cash below 0).

Proof: a Rust test that opens a copy of a database fixture holding KTC lines on Krungthai and an
AEON line on no account, runs `init_db`, and prints the moved rows and `build_wallets`'
`owedSatang`; its output goes in the PR's `## Verification`.

### PR 2: the statement importer files lines on the card (`feat(openjot): statement lines land on the card ...`)

Scope: `statement.rs` (section 6 of the ADR: filing, enabling, the three line kinds, the payment
match, the hand-typed match). The import report gains `matched` (lines absorbed by an existing
record), shown in the import banner beside `duplicates`.

Rust tests:

- `statement::tests::a_ktc_statement_files_its_lines_on_the_ktc_card_and_enables_it`
- `statement::tests::an_aeon_statement_files_on_the_aeon_card`
- `statement::tests::a_payment_line_matching_a_transfer_into_the_card_is_not_written`
- `statement::tests::a_payment_line_turns_an_unreviewed_card_bill_slip_into_a_transfer`
- `statement::tests::a_payment_line_leaves_a_reviewed_slip_alone`
- `statement::tests::an_unmatched_payment_line_is_a_placeholder_needing_review`
- `statement::tests::a_refund_line_is_income_that_does_not_count_as_income`
- `statement::tests::a_hand_typed_card_purchase_absorbs_its_statement_line`
- `statement::tests::two_equal_lines_and_one_typed_purchase_write_one_line`
- `statement::tests::reimporting_a_statement_writes_nothing`
- `statement::tests::a_matched_window_is_five_days_for_payments_and_three_for_purchases`
- update `statement::tests::every_issuer_names_itself_and_reads_a_dated_line` to the card ids

Proof: import a synthetic statement text twice through `import_statement_text` against a scratch
database with one typed purchase and one card-bill slip, and print the records and the card's
balance after each run.

### PR 3: the screens, the Demo and the docs (`feat(openjot): credit cards on the Wallet tab ...`)

Scope: the screens listed above (`WalletView.svelte`, `WalletSheet.svelte`, `ReconcileSheet.svelte`,
the record sheet's Pay the bill entry, `i18n.ts`), the Demo (`src/lib/demo/data.ts`,
`src/lib/demo/wallet.ts`, `src/lib/demo/commands.ts`), the screenshot fixture
(`tests/screenshots/fixture.mjs`: `owedSatang` in every wallets payload), and the docs: the rows in
`docs/user-flows/wallets.md` (Add a card, Update amount owed, Pay the bill), J3 and J6 in
`journeys.md` with their new totals, the README's table and chart, and the card idea (README I21)
removed from every ideas list (apps/openjot rule 11). No new native command, so no new Demo
handler (rule 9).

TS tests:

- `demo-cards.test.mjs`: the Demo's `card_ktc` owes 8,200 ฿ less its purchases after the anchor;
  `owedSatang` and `totalAssetsSatang` follow ADR section 4; a Demo reconcile on the card accepts a
  negative balance and refuses one on a bank; a Demo statement record on a bank moves nothing.
- `demo.test.mjs` keeps passing (no new command).

New screenshot scenes, both themes, 360px: `wallet-tab-with-card`, `card-sheet`,
`card-check-amount-owed`, `card-pay-the-bill`. Existing Wallet tab scenes whose picture changes by
design (the header's Owed on cards line, the Demo's card row) are re-taken in this PR, and the PR
body lists each one with the reason.

Proof: walk Add wallet → KTC → amount owed → Pay the bill in the Demo build at 360px and 1280px,
with the screenshots' paths in `## Verification`.

### PR 4: a bank slip that pays a card bill (`feat(openjot): a card-bill slip is a transfer to the card ...`)

Scope: the slip import path in `commands.rs` (section 7 of the ADR: the payee-mark match, the
enabled-card condition, deleting an unreviewed placeholder), and the slip re-parse, which applies
the same rule to unreviewed slip records only.

Rust tests:

- `commands::tests::a_card_bill_slip_to_an_enabled_card_is_a_transfer`
- `commands::tests::a_card_bill_slip_to_a_disabled_card_stays_spending`
- `commands::tests::a_generic_credit_card_payee_stays_spending`
- `commands::tests::an_incoming_slip_is_never_a_card_bill`
- `commands::tests::a_card_bill_slip_replaces_an_unreviewed_placeholder`
- `commands::tests::a_card_bill_slip_keeps_a_reviewed_placeholder`
- `commands::tests::the_reparse_never_rewrites_a_reviewed_record`

Proof: replay a saved synthetic K PLUS slip text paying KTC through the import path against a
scratch database with `card_ktc` enabled and then disabled, and print the record each time.

This PR updates `docs/user-flows/records.md`'s slip import row when what a card-bill slip costs
the person changes.

## Choices the lead made (2026-12-07; the owner may override)

1. **One card wallet per issuer in v1.** Several cards from one issuer share it. The statement parser reads no card number today, so telling cards apart by their last four digits (ADR 0018) waits until it does.
2. **A statement refund is income that does not count as income.** The app has no negative spending, and a refund must not raise the month's income.
3. **The headline stays "Total assets"**, now with what is owed on cards taken off, and an "Owed on cards −X" line sits under it. It is not renamed "Net worth".
4. **Removing a card that still owes money is refused**, so a debt can never be hidden from the total.
