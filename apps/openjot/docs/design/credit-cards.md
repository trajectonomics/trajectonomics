# Credit cards: edge cases and build plan

The decisions are in [ADR 0020](../adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md).
This file holds what an implementer needs beside them: the starting payee marks, the screens the
model forces, every edge case with its decided behaviour, and the pull requests in order with the
tests each one adds. Issue #1345.

## Starting payee marks

`payee_marks` in `cards.rs` (ADR 0020 sections 2 and 7). The receiver name is lowercased and its
whitespace collapsed. An ASCII mark matches only where it starts and ends at the start or end of
the name or next to a character that is not a letter or digit. A Thai mark matches as a substring,
because Thai has no word spaces, so each is a whole company or product name. None is shared
between issuers, and `บัตรเครดิต` alone is in none.

| Card | Marks |
|---|---|
| `card_kbank` | `kbank plustinum`, `kbank platinum`, `บัตรเครดิตกสิกร` |
| `card_scb` | `cardx`, `scb card` |
| `card_ktc` | `ktc`, `krungthai card`, `เคทีซี`, `บัตรกรุงไทย` |
| `card_krungsri` | `krungsri card`, `krungsri first choice`, `central the1` |
| `card_bbl` | `bbl card`, `bangkok bank card` |
| `card_ttb` | `ttb card` |
| `card_uob` | `uob card` |
| `card_aeon` | `aeon thana sinsap`, `aeon credit`, `aeon card`, `อิออน ธนสินทรัพย์` |

Unit tests fail when one mark matches two issuers, when `ktc` matches inside a longer word
(`bktc`, `ktcx`), when the bare brand `อิออน` (an AEON shop, not the card company) matches, and
when a receiver named `First Choice` alone (a shop) matches: the bare words `first choice` were
dropped for `krungsri first choice` for that reason.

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
  replaces it. A card that owes nothing (in credit or at 0) opens with the amount empty, because
  the record sheet's check key is disabled at 0 or below (`Numpad.svelte:251`, no `allowZero`).
- **Check sheet** on a card (`ReconcileSheet.svelte`, when `wallet.account.kind === "card"`):
  - the field is labelled **Amount owed** and holds `owed = −balance`. It opens on `−computed`
    (with #1338, selected), so an untouched check confirms the computed balance and a card in
    credit opens on its credit (`−200`), never on 0. A first check opens on 0, as a wallet does.
    Session PR A lands first with `reconcilePadValue(expr, touched, computed)` in
    `src/lib/reconcilePad.ts`, the untouched pad following the live balance: a card passes
    `−computed` as its `computed`, through `fieldComputed(computed, isCard)` (below), so the
    untouched card pad follows the live amount owed and "equal" is judged on it;
  - the value is not clamped to 0 on a card: the pad's minus key types a credit (AC, −, 2, 0, 0
    gives `0-200`, `applyReconcileKey` at `amountInput.ts:62-78`, which evaluates to −200). The
    sheet sends `actualSatang: −owed`; every other wallet keeps today's `Math.max(0, …)`
    (`ReconcileSheet.svelte:112`);
  - three gates refuse a negative today, and each lets it through on a card: the clamp above, the
    save condition `satangValue >= 0` inside `canSave` (`ReconcileSheet.svelte:208-215`, at
    `:210`), and the pad's check key, disabled below 0 with `allowZero`
    (`Numpad.svelte:251`). `canSave` calls `canSaveAmount(fieldSatang, isCard)` instead of the
    `>= 0` test, and `Numpad` gains an optional `allowNegative` prop (default `false`, so every
    other pad keeps today's rule) that drops the sign test from the check key; the sheet passes
    `allowNegative={isCard}`. The field's value, not the clamped one, goes to `Numpad`'s
    `satangValue`;
  - Paste and the clipboard chip keep refusing a negative (`clampPastedAmount`,
    `amountInput.ts:86-95`). A card app prints the amount owed as a positive number, and a credit
    is rare enough to type;
  - the sign and default rules live in `reconcilePad.ts`, not in the component, so a Node test
    covers them: `fieldComputed(computed, isCard)` (`−computed` on a card, `null` stays `null`),
    `actualFromField(fieldSatang, isCard)` (`−fieldSatang` on a card, `Math.max(0, fieldSatang)`
    elsewhere), `canSaveAmount(fieldSatang, isCard)` (true on a card for any value, else
    `fieldSatang >= 0`) and `defaultOption(diffSatang, isCard)` (replacing
    `ReconcileSheet.svelte:167-174`: `spending` below 0, at 0 `null`, above 0 `transfer` on a card
    and `income` elsewhere);
  - the difference line shows the change in the amount owed, `−diff`: owing more is
    `↑ Owed +500 ฿` in the spending colour, owing less is `↓ Owed −500 ฿` in the income colour.
    Internally `diff`, `explainSatang` and the default kind keep the balance's sign, so owing more
    defaults to spending and owing less to a transfer from the guessed bank (on a card the default
    for a positive remainder is `transfer`, not `income`);
  - income is labelled **Refund** and starts with `countsAsIncome: false` (today the state starts
    `true`, `ReconcileSheet.svelte:80`, and is sent at `:352`);
  - the payback and repayment cards (ADR 0013, ADR 0015) are hidden, and the engine refuses
    paybacks on a card.
- **Record pickers** list enabled card wallets with the other wallets. A record row on Home shows
  the card's name like any wallet. `HoldingPicker.svelte`'s new-holding list leaves cards out
  (it already leaves out `cash`).
- **Statement import banner** shows `matched` (lines absorbed by a record already in OpenJot)
  beside `duplicates`.

New i18n keys in English and Thai: `creditCards`, `owed`, `inCredit`, `owedOnCards`,
`amountOwed`, `setAmountOwed`, `updateAmountOwed`, `payTheBill`, `refund`,
`statementMatched`, and one message per new error code: `cardNoPockets`, `cardNoHoldings`,
`cardHasBalance` (mapped where `create_pocket`, `add_holding`/`buy_holding` and `remove_wallet`
errors are shown today).

## Edge cases

| Case | Decided behaviour |
|---|---|
| A card with no check yet | Balance unknown: left out of Total assets and of `owedSatang`, counted in `unsetCount`, row shows Set amount owed. |
| A refund larger than what is owed | The balance goes above 0. The row shows In credit, and the amount adds to Total assets. |
| The person types a credit balance | Allowed on a card: an amount owed below 0 (AC, −, 200) saves a balance of `+200`. The sheet's save condition and the pad's check key both allow it on a card (`canSaveAmount`, `allowNegative`). |
| The person pastes a credit (`-200`) on a card | Refused, as on every pad today (`clampPastedAmount`): the field keeps its value. A credit is typed with the minus key. |
| A card in credit, checked without typing | The field opened on `−computed`, so the check confirms the credit: no difference, no record. |
| Closing a card | `remove_wallet` on a card refuses with `card_has_balance` while its balance is known and not 0, so a debt cannot be hidden from the total. At 0 or unknown it disables the card like any wallet; its records stay. Today's `wallet_has_scheduled` check applies too. |
| Two cards from one issuer | They share one card wallet in this version. Their lines and the amount owed add up. |
| A supplementary card on the same statement | Its lines are on the same statement, so they land on the same card wallet. |
| A card in a currency other than THB | Does not occur: Thai statements print foreign purchases in THB, and records stay `currency = 'THB'`. |
| A statement for a card wallet that is not enabled | The import enables it. Its balance stays unknown until the first check. |
| A statement line dated before the card's latest check | It does not count: the check already includes it (ADR 0009). |
| A statement line dated on the check's day, imported later | It counts, under ADR 0009's same-day known limit. A later check corrects it. |
| A check found "owes 3,000 more", then the statement names those purchases | The spending check adjustment shrinks by the purchases written in its window and is deleted at 0; the balance does not move. The month's spending counts each purchase once. |
| The same statement imported after that | Its lines are fingerprinted, so nothing is written and the adjustment does not shrink again. |
| Two checks on one day: the morning owes 3,000 more, the evening 500 more; then the statement names 1,000 of purchases dated before that day | Each line's amount is used once, oldest adjustment first: the morning adjustment shrinks to 2,000 and the evening one stays 500. 1,000 is taken off in all, against 1,000 named. |
| The same, with a morning adjustment of 300 and a 1,000 line | The morning adjustment takes 300 and is deleted, and its 300 claim goes with it (`ON DELETE CASCADE`, `foreign_keys = ON` at `db.rs:293`); the other 700 shrinks the evening one. The line keeps one claim, 700 on the evening adjustment, so a re-import still finds its fingerprint. |
| The person deletes a statement line the import wrote and that shrank an adjustment, then imports the statement again | The adjustment still holds the line's shrink claim, so the fingerprint is found: nothing is written and nothing shrinks again. Decided: the line stays deleted, as the person asked. If the adjustment is gone too (shrunk to 0), the line is written again and there is nothing left to shrink. |
| A card purchase typed after the check, dated in its window, then the statement prints it | The line is absorbed or exact-matched by the typed record, and because that record was created after the adjustment, the line's amount also shrinks the adjustment, so the purchase is not counted in both. |
| A check found "owes less", explained as a transfer from KBank, then the statement prints the payment | The payment line falls in the adjustment's window and is absorbed by it (rule 1); no placeholder. |
| The same, but the bill was paid in two lines (5,000 + 5,000 against a 10,000 adjustment) | Both lines are absorbed: the adjustment holds two `stmt:` claims, and its amount less them still covered each. A re-import finds both fingerprints in `record_claims` and writes nothing. |
| A spending check adjustment that carries a debt, then the statement names its purchases | The adjustment is never shrunk or deleted (`has_debt_links`; deleting would cascade to its debts). The lines are written; the window's spending counts twice until the person edits it. Accepted. |
| A second check on the same day | Its `adjusts_since` is the latest checked anchor dated before today, the first check's window carried forward, never the empty `(today, today]`. A first check corrected the same day gets an empty window and never shrinks. |
| Two transfer check adjustments into the card on one day (5,000 and 1,000), then one payment line of 6,000 | The line is spread oldest first: 5,000 on the first and 1,000 on the second, as two `stmt:` claims. No placeholder is written, so completing one can never move the bank again. |
| A bank or cash record with the same date, amount and payee as a card line | Not a duplicate: `matching_records` counts only records with this card on one side. |
| A hand-typed card purchase also on the statement | Matched by card, amount and a 3-day window (ADR 0020 section 6). The record stays and gets the line's claim; the line is not written. |
| "Starbucks 150" typed on the 5th; the statement prints it on the 5th and the 6th | The exact match gives the line of the 5th to the typed record and claims it. The line of the 6th finds no unclaimed record and is written. The card owes 300. |
| A hand-typed purchase near a statement boundary | Claimed by the first statement that absorbs a line, so the next statement cannot absorb another line into it. |
| A record that holds a claim is deleted, then the statement is imported again | The claim goes with it (`ON DELETE CASCADE`), and the line is written: the person said that record was wrong. |
| Two equal purchases, one typed by hand | The first statement line matches the typed record; the second is written. A second import writes nothing. |
| A hand-typed purchase that the window wrongly matches to a different line of the same amount | The line is not written. The card's balance is still right; only the statement's payee for that line is lost. Accepted. |
| A credit line with no payment prefix that matches a bill payment | Absorbed by rule 1 or 2 like a payment line; only an unmatched non-payment credit becomes income. |
| A payment line with no bank record | Written as a payment placeholder, `needs_review`, from Outside. The card balance is right; the bank is named on review. |
| A placeholder the person completes ("from KBank"), then the KBank slip arrives | The slip is recorded against the completed placeholder (its `slips` row points at it); no second transfer. |
| A second KBank slip of the same amount after that | The placeholder already has a `slips` row, so it is not reused: the slip is written as its own transfer. |
| A card check found "owes less", explained as a transfer from KBank, then the KBank slip for that payment arrives | The slip is recorded against the covering transfer adjustment (its `slips` row points at it, plus a `slip:` claim); KBank does not drop twice. |
| A card check found 5,000 less owed, explained as a transfer from KBank; a 6,000 KBank slip claims 5,000 and writes a 1,000 transfer; then the statement's 6,000 payment line | The line claims 5,000 of the adjustment's `stmt:` room, and its 1,000 rest claims the slip's 1,000 transfer (unclaimed, within 5 days). No placeholder: KBank drops 6,000 in all and the card is credited once. |
| A placeholder, then the person types the bill payment by hand | The record sheet's save (`save_typed_record`) deletes the unreviewed placeholder of that card and amount within 5 days; the typed transfer replaces it. A transfer dated after today deletes nothing. |
| A placeholder, then the person edits an existing slip or purchase into a transfer to the card | The same: any record sheet save that makes a record a transfer into the card deletes the placeholder. Completing the placeholder itself does not. |
| A placeholder, then a KBank check is lower and explained as a transfer to the card | `reconcile_balance` deletes the unreviewed placeholder of that amount dated in the check's window, so the card is not credited twice. Its adjustment saves through `upsert_record`, which deletes nothing. |
| Two equal unreviewed placeholders, then a KBank check explained as a transfer to the card | Exactly one is deleted, by the check's own rule. The other stays for review. |
| A placeholder dated the 10th, a card check on the 12th, then a KBank check on the 15th explained as a transfer to the card | The placeholder is deleted. The card's check already counted it, and the adjustment (dated the 15th) would credit the card again, so the card gets a kept anchor dated the 12th, `set_at` 1 ms after the check's, at the check's balance less the adjustment. KBank drops 5,000; the card stays at what it showed. "Last checked" stays the 12th. |
| The same, but the card was not checked after the placeholder | The placeholder counted on the card and the adjustment replaces it one for one: the card's balance does not change, and no anchor is written. |
| A placeholder, then a recurring transfer into the card falls due | `post_due_recurring` deletes the unreviewed placeholder of that amount within 5 days, through the same helper, so an automatic card payment is not credited twice. |
| The same, owing 7,000 on the 12th, then a statement imported on the 20th with a 1,000 purchase dated the 14th | The kept anchor keeps the check's date, so the line counts: the card owes 8,000. The next card check finds no difference, so nothing is counted twice. |
| A placeholder or slip record with a debt or payback | Never rewritten, shrunk or deleted, and never absorbs a credit line (ADR 0013). A debt-linked purchase on the card may still be claimed by an exact or debit match, because a claim changes nothing on it. |
| An unreviewed card-bill slip turned into a transfer, then any slip import | The re-parse passes over a record whose `to_account_id` is a card, so the transfer stays. |
| A bank slip paying a card that is not enabled | Stays spending under Loans & cards, as today. The re-parse never converts it later. |
| A card-bill slip naming two issuers' marks, or only `บัตรเครดิต` | Ambiguous: stays spending. |
| A cash advance | A transfer from the card to Cash or a bank. The fee is spending on the card. |
| Interest, annual fee, late fee lines | Debits: spending on the card. `classify_local` picks Loans & cards when it can, else `needs_review`. |
| An instalment plan (0% ผ่อน) | Each posted instalment is a debit line. The card app may show the whole remaining plan as owed. The person's check wins, and the difference is resolved like any other. |
| A buy paid by card | Allowed: the card owes more and the holding gains units (ADR 0017). |
| A debt on card spending | Allowed, unchanged (ADR 0013): the record stays on the card. |
| A payback ticked on a card check | Not offered; the engine refuses it with `invalid_payback`. |
| A pocket or a holding on a card | Refused: `card_no_pockets`, `card_no_holdings`. `HoldingPicker` does not offer cards. |
| Own-account digits on a slip that match a card | Never learned: `is_known_wallet` is false for cards, and `teach_own_account` returns early for a card, so a hand edit pointing a slip's transfer at a card teaches nothing either. |
| Old credit lines migrated to placeholders | Dated within 35 days of the migration: `needs_review`. Older: reviewed history (no card check covers them, and they move no bank). |
| An old line the person moved to another wallet before the migration | Left there by the migration, and it still moves no balance. |
| A line the person moves back to a bank after the migration | It stays there: the migration runs once. With no card on either side, it moves no balance. |
| Old card-bill slips recorded as spending | Not rewritten. Old months keep today's double count. |
| The Demo | The Demo's single `card` account is replaced by the eight seeded card wallets, disabled, with `card_ktc` enabled: an anchor owing 8,200 ฿ dated before its three Demo purchases, those purchases moved from `card` to `card_ktc`, and its statement record (`src/lib/demo/commands.ts`) on `card_ktc`. `src/lib/demo/wallet.ts` mirrors sections 1, 3, 4 and 5 of the ADR. |

## Build plan

One order for both designs (this file and [balance-session.md](balance-session.md) list the same
one):

1. **Session PR A**: `expectedSatang`, `counterpartAlreadyChecked`, and the untouched pad
   following the live balance (`reconcilePadValue` in `src/lib/reconcilePad.ts`;
   balance-session.md).
2. **Card PR 1**: the card engine, the migration and the importer, with every TypeScript change
   they force, including the check sheet's money rules on a card.
3. **Card PR 2**: the card screens, the Demo's card data and the docs.
4. **Session PR B**: the session, with its card tests and a card screenshot scene.
5. **Card PR 3**: a bank slip that pays a card bill.
6. **Session PR C**: reopen after a restart.

No OpenJot release is tagged between card PR 1 and card PR 2: PR 1 migrates statement lines onto
card wallets that only PR 2 labels. Each Rust test is in the named module's `tests`; each TS test
is a Node test under `tests/unit/`. Every PR runs `cargo test --lib` and `bun run check` in
`apps/openjot`, and proves its change on the real artifact (root rule 14), as stated per PR.

### Card PR 1: the engine, the migration and the importer (`feat(openjot): card wallets ...`)

One PR, because each half breaks without the other: today's importer writes a credit line as a
transfer from its account with no destination (`statement.rs:549-585`), so pointing it at the card
before the new shapes would make a payment raise what is owed, and leaving it on the bank after
`cards_migrated` is set would strand every new line there.

Scope, Rust: `cards.rs` (new: the registry, `payee_marks` and their matcher, `is_card_kind`,
`replace_placeholder` with the card keeping the balance it showed), `db.rs` (seeding; the
`record_claims` table keyed on `(claim_key, record_id)`, `records.adjusts_since` and
`balance_anchors.kept` added the way `init_db` adds columns today, `db.rs:453`;
`migrate_statement_lines_to_cards`; `save_typed_record`, the record sheet's save that calls
`replace_placeholder` when it makes a record a transfer into a card, while `upsert_record` stays
free of the rule; `post_due_recurring` calling `replace_placeholder` for each posted transfer into
a card), `wallet.rs` (ADR sections 1, 2, 3, 4, 5: `is_wallet_kind`, `owed_satang`, the signed
reconcile rule, paybacks refused on a card, `adjusts_since` on check adjustments with the
same-day carry-forward, read from checked anchors only, `checked_at` read from checked anchors
only, the debt-link rule, a non-card check explained as a transfer into a card calling
`replace_placeholder`, session PR A's counterpart re-anchor now written with `kept = 1`,
`teach_own_account` returning early for a card, the pocket, holding and remove guards),
`holdings.rs` (the holding guard), `statement.rs` (section 6 whole: `Issuer::card_account_id`,
filing and enabling, the exact match that claims one record per line in place of
`matching_records`' count, the claims, the credit and debit match rules, spreading a line over
covering check adjustments oldest first, the shrink claims, `ImportStatementReport.matched`),
`commands.rs` (`save_record` calling `db::save_typed_record`; `is_known_wallet`; the re-parse
guard of section 7; `adjustsSince`, `kept` and `recordClaims` in `export_backup_json`).

Scope, TypeScript: `src/lib/types.ts` (`owedSatang` required on `WalletsPayload`, `matched` on
the import report), `src/lib/walletTotals.ts` (new, `heroSplit`), `WalletView.svelte` (use
`heroSplit`, filter cards out of the bank grid), `src/lib/reconcilePad.ts` (from session PR A:
adds `fieldComputed`, `actualFromField`, `canSaveAmount` and `defaultOption`, the card rules in
"Check sheet" above), `ReconcileSheet.svelte` (every rule that changes money on a card: the field
opens on `−computed` and passes it to `reconcilePadValue`, no clamp, `canSave` through
`canSaveAmount`, `allowNegative` on the pad, sends `−owed`, owing less defaults to a transfer,
income starts with `countsAsIncome: false`, the payback cards are hidden; only the labels, the
Refund wording and the difference colour wait for PR 2), `Numpad.svelte` (the optional
`allowNegative` prop on the check key), `HoldingPicker.svelte` (leave cards out), `defaultWallet.ts`,
`SettingsView.svelte` (leave cards out of the slip bank list), the statement import banner
(`matched`), `i18n.ts` (`statementMatched` and the three error messages), the Demo
(`src/lib/demo/wallet.ts`: `owedSatang`, the card sign rule, the Demo's counterpart re-anchor
marked kept and `checkedAt` read from checked anchors only; `src/lib/demo/commands.ts`:
`import_statement_pdf` returns `matched: 0`), and `tests/screenshots/fixture.mjs` (`owedSatang: 0`
in every wallets payload and `matched` in the import report mock, so `heroSplit` never sees
`undefined`). The field is required, not optional, because this PR updates all three producers.

Rust tests:

- `cards::tests::registry_has_one_card_per_statement_issuer`
- `cards::tests::no_payee_mark_matches_two_issuers`
- `cards::tests::an_ascii_mark_matches_only_on_word_boundaries`
- `cards::tests::the_bare_aeon_brand_is_not_a_card_payee`
- `cards::tests::a_shop_named_first_choice_is_not_a_card_payee`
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
- `wallet::tests::reconcile_accepts_a_credit_balance_on_a_card`
- `wallet::tests::reconcile_on_a_card_resolves_a_lower_amount_owed_as_a_transfer_from_a_bank`
- `wallet::tests::reconcile_refuses_paybacks_on_a_card`
- `wallet::tests::a_check_adjustment_records_the_date_it_adjusts_since`
- `wallet::tests::a_second_check_on_the_same_day_keeps_the_first_checks_window`
- `wallet::tests::a_bank_check_explained_as_a_transfer_to_a_card_deletes_the_unreviewed_placeholder`
- `wallet::tests::a_bank_check_with_two_equal_placeholders_deletes_exactly_one` (two unreviewed KTC placeholders of 5,000; a KBank check 5,000 lower explained as a transfer to `card_ktc`: one placeholder left)
- `wallet::tests::a_cards_own_check_never_deletes_a_placeholder`
- `wallet::tests::a_placeholder_the_cards_check_already_counted_is_replaced_without_crediting_the_card_again` (placeholder of 5,000 on the 10th, a card check on the 12th, a KBank check on the 15th explained as a transfer to the card: the placeholder is gone, KBank is 5,000 lower, the card's balance and `checked_at` are as before, one kept anchor)
- `wallet::tests::a_replaced_placeholder_the_card_had_not_checked_writes_no_anchor`
- `wallet::tests::a_kept_anchor_moves_neither_checked_at_nor_the_next_checks_window`
- `wallet::tests::a_card_purchase_dated_after_the_check_and_imported_after_a_kept_anchor_still_moves_the_card` (card check on the 12th owing 7,000; a KBank check on the 15th explained as a transfer to the card replaces a 5,000 placeholder dated the 10th; a statement imported on the 20th has a 1,000 purchase dated the 14th: the kept anchor's `local_date` is the 12th, the card owes 8,000, and a card check at 8,000 writes no adjustment)
- `wallet::tests::the_counterpart_reanchor_is_a_kept_anchor`
- `wallet::tests::teaching_an_own_account_never_targets_a_card` (an edit points a slip's transfer at `card_ktc` through `upsert_record`; `own_bank_accounts` stays empty)
- `wallet::tests::a_card_refuses_pockets_and_holdings`
- `wallet::tests::removing_a_card_that_owes_money_is_refused`
- `wallet::tests::cards_appear_in_add_wallet` (replaces the `available_accounts` card assertion in the existing test)
- `statement::tests::a_ktc_statement_files_its_lines_on_the_ktc_card_and_enables_it`
- `statement::tests::an_aeon_statement_files_on_the_aeon_card`
- `statement::tests::a_bank_record_with_the_same_date_amount_and_payee_is_not_a_duplicate`
- `statement::tests::a_payment_line_matching_a_transfer_into_the_card_is_claimed_by_it_and_not_written`
- `statement::tests::a_credit_without_a_payment_prefix_still_matches_a_bill_payment`
- `statement::tests::a_payment_line_turns_an_unreviewed_card_bill_slip_into_a_transfer`
- `statement::tests::a_payment_line_leaves_a_reviewed_slip_alone`
- `statement::tests::a_payment_line_leaves_a_slip_with_a_debt_alone`
- `statement::tests::an_unmatched_payment_line_is_a_placeholder_needing_review`
- `statement::tests::an_unmatched_refund_line_is_income_that_does_not_count_as_income`
- `statement::tests::a_hand_typed_card_purchase_absorbs_its_statement_line_and_is_claimed`
- `statement::tests::an_exact_duplicate_claims_its_record_so_the_next_days_line_is_written` ("Starbucks 150" typed on the 5th, lines on the 5th and the 6th: one written, the card owes 300)
- `statement::tests::a_claimed_purchase_never_absorbs_a_line_from_a_second_statement`
- `statement::tests::deleting_a_claimed_record_releases_its_line_to_the_next_import`
- `statement::tests::two_equal_lines_and_one_typed_purchase_write_one_line`
- `statement::tests::reimporting_a_statement_writes_nothing`
- `statement::tests::a_matched_window_is_five_days_for_payments_and_three_for_purchases`
- `statement::tests::statement_purchases_shrink_a_spending_check_adjustment_and_delete_it_at_zero`
- `statement::tests::two_same_day_adjustments_shrink_by_each_line_once_oldest_first` (morning 3,000 more, evening 500 more, 1,000 of lines: 2,000 and 500 left)
- `statement::tests::a_line_larger_than_the_oldest_adjustment_carries_its_rest_to_the_next` (300 and 3,000, a 1,000 line: the first deleted with its claim, the second 2,300 holding one 700 claim; a re-import writes nothing)
- `statement::tests::deleting_a_written_line_and_reimporting_never_shrinks_an_adjustment_twice`
- `statement::tests::a_line_absorbed_by_a_purchase_typed_after_the_check_shrinks_the_adjustment`
- `statement::tests::a_line_exact_matched_by_a_purchase_typed_after_the_check_shrinks_the_adjustment`
- `statement::tests::a_payment_line_is_spread_over_two_same_day_transfer_adjustments`
- `statement::tests::shrinking_a_check_adjustment_leaves_the_card_balance_unchanged`
- `statement::tests::a_payment_line_in_a_transfer_check_adjustments_window_is_absorbed`
- `statement::tests::one_transfer_check_adjustment_absorbs_a_bill_paid_in_two_lines_and_a_reimport_writes_nothing`
- `statement::tests::a_slip_then_its_payment_line_claims_the_slips_transfer_for_the_rest` (a card check 5,000 less owed, explained as a transfer from KBank; a 6,000 KBank slip claims 5,000 and writes a 1,000 transfer; the 6,000 payment line: two `stmt:` claims, 5,000 and 1,000, no placeholder, KBank 6,000 lower in all, the card's balance unchanged by the import)
- `statement::tests::a_check_adjustment_with_a_debt_is_never_shrunk_or_deleted`
- update `statement::tests::every_issuer_names_itself_and_reads_a_dated_line` to the card ids
- `commands::tests::a_slip_never_teaches_an_account_number_to_a_card`
- `commands::tests::the_reparse_never_rewrites_a_transfer_into_a_card` (rule 2 turns a slip into a bill payment, then `run_reparse_slips_inner(&conn, false)` and `(&conn, true)` leave its kind, `to_account_id` and category as they were)
- `db::tests::saving_a_typed_bill_payment_deletes_the_unreviewed_placeholder` (through `save_typed_record`)
- `db::tests::saving_a_typed_bill_payment_keeps_a_reviewed_placeholder`
- `db::tests::editing_a_slip_into_a_bill_payment_deletes_the_unreviewed_placeholder`
- `db::tests::completing_a_placeholder_deletes_no_other_placeholder`
- `db::tests::a_bill_payment_dated_after_today_deletes_no_placeholder`
- `db::tests::upsert_record_never_deletes_a_placeholder` (the same transfer saved through `upsert_record`: the placeholder stays)
- `db::tests::a_typed_bill_payment_dated_after_the_cards_check_keeps_the_card_balance`
- `db::tests::a_due_recurring_card_payment_replaces_the_unreviewed_placeholder`
- `commands::tests::the_backup_carries_adjusts_since_and_record_claims`
- `db::tests::migration_moves_ktc_lines_from_krungthai_to_the_ktc_card`
- `db::tests::migration_moves_aeon_lines_from_no_account_to_the_aeon_card`
- `db::tests::migration_turns_old_credit_lines_into_placeholders_and_refunds`
- `db::tests::migration_marks_only_recent_placeholders_for_review`
- `db::tests::migration_moves_a_statement_buy_onto_the_card`
- `db::tests::migration_leaves_lines_the_person_moved_elsewhere`
- `db::tests::migration_keeps_updated_at`
- `db::tests::migration_enables_only_cards_that_received_lines`
- `db::tests::migration_runs_once_and_is_a_no_op_on_an_empty_database` (run `init_db` twice; move a line back by hand between runs and check it stays)

TS tests: `wallet-totals.test.mjs` (`heroSplit` with no card, with a card owing, with a card in
credit, with cash below 0); `reconcile-pad.test.mjs` gains `a card's untouched pad follows the
live amount owed` (`reconcilePadValue` with `fieldComputed(−1_245_000, true)` shows 12,450),
`a card sends minus the amount owed, unclamped; a wallet still clamps at 0`, `canSaveAmount lets
a card save a negative amount owed and refuses a negative balance elsewhere`
(`canSaveAmount(−20_000, true)` is true, `canSaveAmount(−20_000, false)` is false, 0 is true for
both), and `owing less on a
card defaults to a transfer; a wallet's rise defaults to income`; `demo-cards.test.mjs` (a Demo reconcile on a card accepts a negative
and a positive balance and refuses paybacks; a negative one on a bank is refused; `owedSatang`
follows ADR section 4); `demo.test.mjs` keeps passing (no new command). The existing screenshot
baselines must not change in this PR.

Proof: a Rust test that opens a copy of a database fixture holding KTC lines on Krungthai and an
AEON line on no account, runs `init_db`, then imports a synthetic KTC statement twice through
`import_statement_text` with one typed purchase, one card-bill slip and one spending check
adjustment in place, and prints the moved rows, the records written, `matched`, the adjustment's
amount and `build_wallets`' `owedSatang` after each step. Its output goes in `## Verification`.

### Card PR 2: the screens, the Demo's cards and the docs (`feat(openjot): credit cards on the Wallet tab ...`)

Scope: the screens listed above that PR 1 did not do (`WalletView.svelte`'s rows, header line and
Add wallet group, `WalletSheet.svelte`, `ReconcileSheet.svelte`'s card labels and difference line,
the record sheet's Pay the bill entry, `i18n.ts`), the Demo's card data (`src/lib/demo/data.ts`,
`src/lib/demo/commands.ts`: the eight card wallets and `card_ktc` as in the edge table), and the
docs: the rows in `docs/user-flows/wallets.md` (Add a card, Update amount owed, Pay the bill), J3
and J6 in `journeys.md` with their new totals, the README's table and chart, and the card idea
(README I21) removed from every ideas list (apps/openjot rule 11). No new native command, so no new
Demo handler (rule 9).

TS tests: `demo-cards.test.mjs` gains: the Demo's `card_ktc` owes 8,200 ฿ plus its three
purchases dated after the anchor; a Demo statement record on a bank moves nothing.

New screenshot scenes, both themes, 360px: `wallet-tab-with-card`, `card-sheet`,
`card-check-amount-owed`, `card-check-in-credit` (the field at −200 with the check key enabled),
`card-pay-the-bill`. Existing Wallet tab scenes
whose picture changes by design (the header's Owed on cards line, the Demo's card row) are
re-taken in this PR, and the PR body lists each one with the reason.

Proof: walk Add wallet → KTC → amount owed → Pay the bill in the Demo build at 360px and 1280px,
with the screenshots' paths in `## Verification`.

### Card PR 3: a bank slip that pays a card bill (`feat(openjot): a card-bill slip is a transfer to the card ...`)

Scope: the slip import path in `commands.rs` (ADR section 7: the payee-mark match, the
enabled-card condition, recording a slip against a completed placeholder no slip points at yet or
spreading it over covering transfer check adjustments oldest first as `slip:` claims, replacing an
unreviewed placeholder through card PR 1's `replace_placeholder`). The re-parse guard is already
in card PR 1.

Rust tests:

- `commands::tests::a_card_bill_slip_to_an_enabled_card_is_a_transfer`
- `commands::tests::a_card_bill_slip_to_a_disabled_card_stays_spending`
- `commands::tests::a_generic_credit_card_payee_stays_spending`
- `commands::tests::an_incoming_slip_is_never_a_card_bill`
- `commands::tests::a_card_bill_slip_replaces_an_unreviewed_placeholder`
- `commands::tests::a_card_bill_slip_is_recorded_against_a_completed_placeholder_from_its_bank`
- `commands::tests::a_card_bill_slip_keeps_a_completed_placeholder_from_another_bank`
- `commands::tests::a_second_card_bill_slip_never_reuses_a_placeholder_a_slip_already_claimed`
- `commands::tests::a_card_bill_slip_is_recorded_against_a_covering_transfer_check_adjustment` (a KTC check owing 5,000 less, explained as a transfer from KBank, then the KBank slip of 5,000 dated in its window: no new record, KBank's balance unchanged by the slip)
- `commands::tests::a_card_bill_slip_and_its_statement_line_both_land_on_one_adjustment`
- `commands::tests::a_card_bill_slip_replaces_the_placeholder_left_for_the_rest_of_a_spread_line` (a 5,000 transfer adjustment, a 6,000 payment line leaving a 1,000 placeholder, then the 6,000 slip: the placeholder is gone, one 1,000 transfer, the card credited 6,000 once)
- `commands::tests::a_card_bill_slip_is_spread_over_two_same_day_transfer_adjustments` (5,000 and 1,000 adjustments from KBank, a 6,000 slip: two `slip:` claims, no record written, KBank unchanged by the slip)
- `commands::tests::a_card_bill_slip_replacing_a_placeholder_the_card_already_counted_keeps_the_card_balance`
- `commands::tests::a_card_bill_slip_never_deletes_a_placeholder_with_a_debt`
- `commands::tests::the_reparse_keeps_a_card_bill_slip_transfer`

Proof: replay a saved synthetic K PLUS slip text paying KTC through the import path against a
scratch database with `card_ktc` enabled and then disabled, and print the record each time.

This PR updates `docs/user-flows/records.md`'s slip import row when what a card-bill slip costs
the person changes.

## Choices the lead made (2026-12-07; the owner may override)

1. **One card wallet per issuer in v1.** Several cards from one issuer share it. The statement parser reads no card number today, so telling cards apart by their last four digits (ADR 0018) waits until it does.
2. **A statement refund is income that does not count as income.** The app has no negative spending, and a refund must not raise the month's income.
3. **The headline stays "Total assets"**, now with what is owed on cards taken off, and an "Owed on cards −X" line sits under it. It is not renamed "Net worth".
4. **Removing a card that still owes money is refused**, so a debt can never be hidden from the total.
5. **Migrated payment placeholders older than 35 days stay reviewed.** Only recent ones ask for the bank; older ones predate any card check and move no bank, so asking would add review items with no effect on a balance.
6. **A check adjustment shrinks when the statement names its purchases**, rather than the statement's lines being dropped, so the month's spending shows the real merchants and categories. One with a debt never shrinks.
7. **Claims live in a `record_claims` table, not a column on `records`.** One adjustment can stand for a bill paid in two lines, or for a payment line and its slip; a column would hold one.
8. **A deleted statement line stays deleted while an adjustment holds its claim.** The alternative, writing it again and shrinking the adjustment a second time, takes the same money off twice.
9. **A due recurring transfer into a card replaces a placeholder, like a typed one.** An automatic card payment is the same payment the statement printed.
10. **A replaced placeholder never moves the card.** When the card's check already counted it, the card keeps the balance it showed through a kept anchor, and "last checked" stays the person's check.
