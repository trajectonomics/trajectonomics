# Balance update session (I11, #1342): design

The engine decision is [ADR 0021](../adr/0021-a-balance-session-is-a-series-of-ordinary-checks.md):
a session is a series of ordinary balance checks and holding checks, each saved when the person
confirms it. This file holds what an implementer builds to: the items and their order, each
step, the edge cases, the tap count, and the PRs with their tests.

Builds on #1338 (the old value opens selected, so the first digit replaces it) and #1341 (the
"Use ฿N?" clipboard chip inside `Numpad.svelte`). The session gets both because every step uses
the same pad. Credit cards (#1345, [ADR 0020](../adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md))
are walked first, with the card check sheet (see "A credit card").

Code read for this design: `src-tauri/src/wallet.rs:1529-1789` (`reconcile_balance`),
`src-tauri/src/holdings.rs:1114-1151` (`update_holding`), `ReconcileSheet.svelte`,
`HoldingSheet.svelte:130-176`, `WalletView.svelte`, `src/lib/walletSort.ts`, `src/lib/api.ts`,
`src/lib/types.ts:47-190`, `src/lib/demo/wallet.ts:824`, `tests/screenshots/fixture.mjs:765-834`.

## 1. Engine

No new command. Two existing commands do the writes:

| Step | Command | Writes |
|---|---|---|
| Slot (a wallet's main slot or a pocket) | `reconcile_balance` (`api.reconcileBalance`) | ADR 0009's anchor, plus an adjustment or payback record when the balance differs |
| Holding | `update_holding` (`api.updateHolding`) | ADR 0014's holding check |

Two changes to `reconcile_balance` in PR A: the optional guard `expectedSatang`, and the optional
`counterpartAlreadyChecked`. PR B adds `adjustmentId` and `counterpartAdjustmentIds` for the
counterpart's shrink below.

Rust (`src-tauri/src/wallet.rs`, `ReconcileBalanceInput`):

```rust
pub struct ReconcileBalanceInput {
    pub account_id: String,
    pub pocket_id: Option<String>,
    pub actual_satang: i64,
    pub local_date: String,
    pub resolution: Option<BalanceResolution>,
    #[serde(default)]
    pub paybacks: Vec<ReconcilePayback>,
    /// The computed balance the person was shown (ADR 0021). `None` skips the check.
    #[serde(default)]
    pub expected_satang: Option<i64>,
    /// The transfer's counterpart slot was already confirmed in this session (ADR 0021).
    #[serde(default)]
    pub counterpart_already_checked: bool,
    /// PR B: the id the adjustment record takes. Refused with `adjustment_id_taken` when taken.
    #[serde(default)]
    pub adjustment_id: Option<String>,
    /// PR B: adjustments this session's steps wrote on the transfer's counterpart today.
    #[serde(default)]
    pub counterpart_adjustment_ids: Vec<String>,
}
```

In `reconcile_balance`, right after `computed` is worked out inside the transaction and before
the `match computed`:

```rust
if let Some(expected) = input.expected_satang {
    if computed != Some(expected) {
        return Err("balance_changed".to_string()); // the transaction is dropped: nothing written
    }
}
```

When `counterpart_already_checked` is true, the remainder is explained as a `transfer`, and the
counterpart slot has an anchor, the transaction also:

1. works out the counterpart slot's computed balance `c` **before** writing the transfer record;
2. writes the transfer record as today;
3. inserts an anchor on the counterpart slot at `c`, `local_date = input.local_date`, with
   `set_at` after the transfer record's `created_at` and after the counterpart's latest anchor
   (the same rule the slot's own anchor follows);
4. writes the slot's own anchor as today.

The counterpart then stays at the balance the person confirmed, plus anything recorded on it
since. A counterpart with no anchor, a counterpart in Outside, or any other resolution kind
ignores the flag. The Demo's `reconcileBalance` mirrors it. From card PR 1 the anchor of step 3
is written with `kept = 1` (ADR 0020 section 5), so the counterpart's "last checked" stays its own
step's check. When the counterpart is a card and the same check also replaces a payment
placeholder (ADR 0020 section 6), both rules ask for the same anchor value, the card's balance
before the transfer, and one anchor is written.

**The counterpart's own explanation shrinks (session PR B).** Re-anchoring keeps the
counterpart's balance, but not its explanation. Example: KBank is checked first, 5,000 lower,
and saved with the default, spending. SCB is then 5,000 higher, explained as a transfer from
KBank with the flag. KBank stays where the person put it, but its 5,000 of spending stays too,
and the month's spending counts money that only moved.

So, from session PR B, the session names the records it may shrink. Every slot step that saves a
spending or income resolution sends a fresh `adjustmentId` (`crypto.randomUUID()`, a new one per
attempt, so a `balance_changed` retry never collides), and the engine gives the adjustment record
that id. A record that already has it refuses the check with `adjustment_id_taken`. When the step
saves, the session stores the id under the step's key. A later step whose explanation is a
transfer sends `counterpartAdjustmentIds`: the ids stored under the counterpart slot's key, only
while that key's outcome is `updated`. The same transaction then shrinks each listed record
oldest first (by `created_at`), each by at most its own amount and all together by at most the
transfer's amount, and deletes a record at 0. A listed record is passed over unless it still
exists and is a check adjustment on the counterpart slot (`adjusts_since IS NOT NULL`, ADR 0020
section 5, from card PR 1), with `local_date = input.local_date` and the kind the transfer undoes:
`spending` when the transfer takes money out of the counterpart, `income` when it puts money in.
No balance moves: each record is dated on the check's day and created before the counterpart's
anchor, and the counterpart is re-anchored at `c` anyway. Under ADR 0020's rule, a record where
`has_debt_links` (`debts.rs:621`) is true is never shrunk or deleted, because `debts.record_id`
is `ON DELETE CASCADE` (`debts.rs:167`); a payback record is such a record.

Only records this session wrote are touched. Example: a morning check records a real 300 purchase
on KBank. In the evening session KBank is `checked` with no record, because the 5,000 move was
already imported as a slip. SCB is then explained as a transfer from KBank: the KBank key holds no
id, so nothing shrinks and the morning's 300 stays. A search for "the newest same-day spending
adjustment" would have deleted it.

Why shrink rather than accept it with a hint: the false spending lands in the month's Summary,
and the person would have to find a record named "Balance adjustment" and edit it by hand, which
the session exists to save. The rule touches only records this session wrote on the same day, and
it cannot move a balance. It waits for session PR B because PR A lands before `adjusts_since`
exists, and nothing sends the ids until PR B.

TypeScript (`src/lib/types.ts`):

```ts
export interface ReconcileBalanceInput {
  accountId: string;
  pocketId: string | null;
  actualSatang: number;
  localDate: string;
  resolution: BalanceResolution | null;
  paybacks?: ReconcilePayback[];
  /** The computed balance the person was shown (ADR 0021). Omitted or null skips the check. */
  expectedSatang?: number | null;
  /** The transfer's counterpart was already confirmed in this session (ADR 0021). */
  counterpartAlreadyChecked?: boolean;
  /** PR B: the id the adjustment record takes. */
  adjustmentId?: string | null;
  /** PR B: adjustments this session's steps wrote on the transfer's counterpart today. */
  counterpartAdjustmentIds?: string[];
}
```

`api.reconcileBalance` keeps its signature. The Demo's `reconcileBalance`
(`src/lib/demo/wallet.ts:824`) applies the same guard. `ReconcileSheet` sends
`expectedSatang: computed` whenever `computed !== null` (on its own and in a session), and maps
`balance_changed` to the new i18n key `balanceChanged`: "A new record changed this balance.
Check the difference, then save again."

**The untouched pad follows the live balance** (in `ReconcileSheet`, alone and in a session).
The sheet keeps a `touched` flag. Every key the pad hands to `onKey` sets it: the digits, `.`,
the operators `+ − × ÷ %`, AC and backspace (the buttons at `Numpad.svelte:213-235`, each through
`press`, `:67-70`). Paste (`pasteClipboard`, `:51-61`) and the clipboard chip (`useOffer`,
`:77-81`) set it too; both arrive through `onInput`, not `onKey`. The check key does not (it calls
`onSubmit`, `Numpad.svelte:246-254`), and neither does `=` on a pad that shows it (a `single` pad,
`:237-244`; it reaches `onKey` through `press`): pressing it on an untouched pad must not freeze
the value it showed. `padKeyTouches(key)` in `reconcilePad.ts` holds that rule. Until it is set,
`expr` is re-derived from the live `computed` whenever the payload reloads, and stays selected
(#1338's selection is re-applied), so the first digit still replaces it. "Equal" (outcome
`checked`, no resolution) is judged against the live `computed`, never against the value the step
opened on. Once `touched` is set, the typed value stays and only the difference follows the live
`computed`. So a slip imported while the step is open is never booked back by an untouched check.

Error codes a step can show, all existing except the first:

| Code | When | The step |
|---|---|---|
| `balance_changed` | the slot's computed balance moved since the step showed it | reloads the wallets, keeps the typed value, shows the new difference and `balanceChanged`, waits for the check key |
| `adjustment_id_taken` (PR B) | a record already has the `adjustmentId` sent | stays and shows the generic save error. With a fresh UUID per attempt this happens only on a client bug |
| `negative_balance` | `actualSatang < 0` on a wallet that is not a card | stays and shows the message. The sheet clamps the value to 0 on such a wallet (`ReconcileSheet.svelte:112`), so this is the engine's backstop. A card accepts a negative balance (ADR 0020), and its save condition and check key allow one (credit-cards.md, "Check sheet") |
| `resolution_required`, `resolution_kind_invalid` | the explanation does not match the difference's sign | stays and shows the message. With the guard this happens only on a client bug |
| `invalid_payback`, `paybacks_exceed_difference`, `unknown_debt` | as in `ReconcileSheet` | the same |
| `unknown_holding`, `units_invalid`, `amount_invalid` | `update_holding` | stays and shows the message. `unknown_holding` marks the step `gone` |

## 2. Items and order

Items are worked out once, when the session starts, by `sessionItems` in `src/lib/balanceSession.ts`
from the `WalletsPayload` that `WalletView` already holds:

1. Card wallets first, then every other wallet, each group in the Wallet tab's order:
   `sortWallets(payload.wallets, mode, customOrder, lang)` with the saved mode and order
   (`loadWalletSortMode`, `loadWalletOrder`), split stably on `account.kind === "card"`. A bill
   payment explained on a card step moves a bank before that bank's step shows its balance. The
   list already holds only listed wallets, so hidden and never-used wallets are not walked.
2. Inside each wallet, in this order:
   - the **main slot**, unless the wallet is an investment app whose cash is not in use
     (`account.kind === "invest" && !mainInUse`, ADR 0014);
   - each **pocket** with `archived === false`, in the payload's order (the order `WalletSheet`
     lists them);
   - each **holding**, in the payload's order, except:
     - a sold-out holding (`units === "0"`);
     - a holding valued by the price feed in the last 7 days (`priceSource === "feed"` and
       `valueAsOf` no more than `FEED_FRESH_DAYS = 7` days before now). The feed already values
       it (#1334), and a typed value would lose to the next newer feed price anyway.

Included on purpose:

- **A slot with no balance yet** (`balanceSatang === null`). It is what the hero's "N wallets
  need a balance" line asks for. Its step is a first balance (no difference, no explanation).
- **The Cash wallet** when it is listed. Skip costs one tap.
- **A holding with no value** (`valueSatang === null`). Its step asks for the value.
- **A feed-valued holding whose newest price is older than 7 days** (the feed is off, or the
  class is not served).

Item keys: `slot:<accountId>:<pocketId or "main">` and `holding:<holdingId>`. The key list is
fixed when the session starts. A key is looked up again in the live payload at every step.

## 3. The steps

### Entry

The Wallet tab's hero gets a button under the total: **Update balances**, with the item count.
It is hidden when `sessionItems` returns nothing. When an unfinished session from today is
stored, the button reads **Continue (3 of 6)** and opens on that session's current step. One tap
either way. The "N wallets need a balance" line stays as text.

### A slot step

`ReconcileSheet` in session mode (a new optional `session` prop):

- The header shows the progress (`2 / 6`, with a thin bar), the slot label, **‹ Back** (hidden
  on the first step), **Skip**, and the close X.
- The pad is **open** on every step, including a slot that has a balance, and the old value is
  selected (#1338's mechanism), so the first digit replaces it. The clipboard chip (#1341) shows
  inside the pad when the clipboard holds an amount. Paste still works.
- While the typed value differs from the old one, a one-line summary sits directly above the pad:
  `↓ ฿1,250 · Spending · Food`, which is the explanation the check key will save (the default
  from the sign plus `reconcile_guess`'s category, as the sheet does today). A tap on the line
  closes the pad and shows the sheet's full explanation controls (chips, category, transfer
  counterpart, paybacks card). Their own Save button saves and moves on.
- The pocket's Edit and Remove are hidden in session mode.
- **Check key:**
  - value equal to the live `computed` (always so while the pad is untouched) →
    `reconcileBalance` with no resolution and `expectedSatang`. That writes an anchor at the same
    amount, the sheet's existing "mark as checked" (wallets.md row 20). Outcome `checked`. Then
    the next step.
  - value different → `reconcileBalance` with the summary line's explanation (or what the
    person chose in the full controls) and `expectedSatang`. When the explanation is a transfer
    whose counterpart slot's key is `updated` or `checked` in this session, it also sends
    `counterpartAlreadyChecked: true`, and `counterpartAdjustmentIds` with the ids stored under
    that key (none unless it is `updated`). A spending or income explanation sends a fresh
    `adjustmentId`. Outcome `updated`. Then the next step.
  - a first balance (no old value) → `reconcileBalance` with no resolution and no
    `expectedSatang`. In session mode the check key stays disabled until `touched` is set (any
    pad key but the check key, Paste or the chip), so a stray tap on a step that opened on 0 cannot save 0; typing
    `0` and the check key still saves a real 0. The sheet alone keeps today's behaviour (#1333:
    opening on 0 and saving it). Outcome `updated`.
- In session mode the sheet calls `onSaved(next, outcome, adjustmentId)` (the id it sent, or
  `null`) and does **not** call `onClose`. The
  controller moves on. It moves on because the call succeeded, never because the payload
  changed, because the screenshot fixture's mock returns the same payload.

### A holding step

A new `SessionHoldingStep.svelte`, the same chrome as a slot step:

- The holding's name and wallet badge, the units as a read-only line (`0.0425 BTC`), and where
  the old value came from ("from your check on 3 Nov", "from your buy", "from the price feed").
- The pad, open, with the old value selected, or empty with the "Value now" placeholder when the
  value is unknown. The chip and Paste work the same way. Whatever the pad's calculator accepts
  (for example units × price) is evaluated with `evalCalcExpression`, as in `ReconcileSheet`.
- The check key needs a value above 0. A sold-out holding is a units change: the **Units
  changed?** link opens `HoldingSheet` for this holding. When it saves, the step counts as
  `updated` and moves on.
- **Check key** → `api.updateHolding({ holdingId, name, units, valueSatang, costSatang })`, with
  `name`, `units` and `costSatang` taken from the live `HoldingItem` (units and cost already
  include the counted buys, ADR 0017):
  - value equal to the old one → `valueSatang: null`. That appends a check that refreshes "last
    checked" and leaves the value deriving, the same rule as `HoldingSheet.svelte:167`. Outcome
    `checked`.
  - value different, or the old value unknown → `valueSatang` is the typed value. Outcome
    `updated`.
- Units are never asked in a session: they change only through a buy (ADR 0017) or a sell (the
  link above).

### Skip, Back, quit, and the end

- **Skip** writes nothing. Outcome `skipped` (an item already `updated` or `checked` on an
  earlier visit keeps that outcome). Then the next step.
- **Back** goes to the previous item, passing over `gone` items, and shows its **current**
  value: what was just saved, or the old value if it was skipped. Saving it again writes another
  check, ADR 0009's correction path. Back never undoes a save.
- **Quit** (the X, or Android Back once the pad has closed: the pad claims the first Back, as it
  does today) closes the session with no confirm. Every saved step stays saved. Only the digits
  typed on the open step are lost. The stored session stays so that **Continue** can pick it up
  today.
- **The end.** After the last step:
  - nothing skipped or gone → the session closes at once, the stored session is cleared, and the
    Wallet tab's existing notice shows `6 updated · Total ฿1,234,567 (↑ ฿12,000)`. No extra tap.
  - something skipped → a summary step: counts per outcome, the change in Total assets since the
    session started, and the skipped items as rows (a tap goes back to that step), with **Done**
    (clears the stored session and closes).
  - a step opened from the summary returns to the summary when it is saved or skipped, never to
    the step after it, so finished steps are not walked again. Back on that step also returns to
    the summary.

## 4. Edge cases

| Case | Behaviour |
|---|---|
| Zero items | The Update balances button is hidden. |
| One item | The same flow with `1 / 1`. No Back. The end rules apply. |
| A skipped item | Nothing written. Listed on the summary, where a tap goes back to it. |
| Value equal to the old one | Slot: an anchor at the same amount (`checked`, no record). Holding: a check with `valueSatang: null` (`checked`, the value keeps deriving). |
| Typed 0 on a slot | Saved. A real 0 is an emptied wallet (`allowZero`, as `ReconcileSheet` does today). On a slot with no balance the 0 must be typed: the check key is disabled until a key is pressed. |
| A card in the session | Walked before the other wallets. The step asks for the amount owed (ADR 0020 section 5); `startValue`, `stepOutcome` and `expectedSatang` use the signed balance. |
| A transfer explanation into a wallet already confirmed in the session | `counterpartAlreadyChecked: true`: the counterpart is re-anchored at its balance from before the transfer, so it stays at what the person confirmed. |
| That counterpart's own step saved its difference as spending or income today (KBank 5,000 lower as spending, then SCB +5,000 as a transfer from KBank) | From PR B, the session sends the id KBank's step gave its adjustment, and the same transaction shrinks that record by 5,000 and deletes it at 0, so the month's spending does not count money that only moved. A record with debt links is never touched; a transfer adjustment or an earlier day's adjustment is left alone. |
| The counterpart's step this session was `checked`, and an earlier check today wrote a real adjustment (a morning check recorded a 300 purchase on KBank; the evening session's KBank step is `checked`; SCB is then explained as a transfer from KBank) | Nothing shrinks: the KBank key holds no id, and the engine touches only the ids it is sent. The morning's 300 stays. |
| The counterpart's step was saved twice in this session (Back, then a correction) | Both adjustment ids are stored under its key, and the transfer shrinks them oldest first, by the transfer's amount in all. |
| A transfer explanation into a wallet not yet walked | No flag. The counterpart's computed balance moves now, and its own step shows the new value. |
| Typed 0 on a holding | The check key is disabled. Units changed? opens `HoldingSheet`. |
| Negative | On a wallet that is not a card the sheet clamps a typed `0-200` to 0 (`ReconcileSheet.svelte:112`); the engine's `negative_balance` stays as the backstop, and the step stays with the message. On a card a negative amount owed is a credit balance: the check key is enabled for it (card PR 1's `canSaveAmount` and `allowNegative`) and it is saved. Paste and the chip read only positive amounts on every step. |
| A slip import moves the slot while its step is open | The controller reloads `get_wallets` after every save and when the page becomes visible again (`visibilitychange`). An untouched pad then shows the new `computed`, selected, and the check key saves it as `checked`. A typed value stays, and the difference line follows the live `computed`. If the reload lost the race, `expectedSatang` makes the engine refuse `balance_changed`, and the step reloads, keeps the typed value and asks again. |
| A step reopened from the summary | Saving or skipping it returns to the summary, not to the next step. |
| A slot or holding disappears mid-session (a wallet removed, a holding removed through Units changed?) | At step start its key is not in the payload: outcome `gone`, passed over by the walk and by Back, and counted on the summary. A step opened from the summary that is `gone` returns to the summary. |
| A new wallet or holding appears mid-session | Not added. It joins the next session. |
| The WebView is killed mid-session | Saved steps are in SQLite. The session state is in localStorage (`openjot_balance_session`, written after every action). On return, the hero offers Continue at the current step. PR C also reopens it on its own after a cold start within 30 minutes of the last action. |
| The session spans midnight | Each save uses `todayYmd()` at save time, as the sheet does. A stored session whose `localDate` is not today is discarded on load. What it saved stays. |
| A malformed or old-version stored session | Read as none (`loadSession` returns `null`). |
| A credit card | See below. |

### A credit card (#1345, ADR 0020)

A card is a wallet whose main slot holds a **signed** balance: minus the amount owed, above 0 when
the card is in credit. The session follows that model and never flips a sign itself:

- `sessionItems` walks every listed card wallet first, a card with no balance included (its step
  is a first check asking for the amount owed). ADR 0020 section 5 says the same.
- `startValue` returns the signed `balanceSatang`; `stepOutcome` compares it with the signed value
  the sheet will send (`−owed`); `expectedSatang` is the signed computed balance.
- The step is `ReconcileSheet`'s card mode: the field is the amount owed, opening on `−computed`,
  with no clamp; the difference line reads as the change in the amount owed; owing less defaults
  to a transfer from the guessed bank, and the payback cards are hidden.
- With cards first, a card's transfer explanation usually names a bank not yet walked, so the
  bank's own step shows the moved balance. When the bank was already confirmed (Back, or a step
  reopened from the summary), `counterpartAlreadyChecked` keeps it where the person put it.

## 5. Tap count for J3

The J3 setup from `journeys.md`: three bank wallets (KBank, SCB, TrueMoney, one main slot each), a
credit card (a card wallet once card PR 2 has landed), and three holdings in a Thai-fund app, a US-stock app and a gold app.
The feed serves only crypto today (ADR 0014), so all three holdings are asked. The counts follow
the README's rules, with each numpad key counted as a tap, as journeys do. Five digit keys per
number, as in J3 today.

**Before** (journeys.md J3): `Taps: 43 · Fields: 3 · Gestures: 6 · App switches: 14`.

**After**, with #1338, #1341 and this design:

1. Wallet tab (1).
2. Update balances (1). The session opens on KBank, with the pad open and the old value
   selected.
3. For each of KBank, SCB, TrueMoney: ⇄ the bank app, read the number, ⇄ back to the open step.
   Five digit keys, then the check key (6). The difference line already reads spending or
   income, so no extra tap. Three times: 18.
4. The credit card (walked first in the session; listed here to keep J3's order): ⇄ the card
   app, ⇄ back, five digit keys for the amount owed, then the check key (6).
5. For each holding: ⇄ the broker, ⇄ back. Five digit keys, then the check key (6). Three times: 18.
6. The last check closes the session with a notice. Nothing was skipped, so there is no Done.

`Taps: 44 · Fields: 0 · Gestures: 0 · App switches: 14` (38 for the six non-card steps and the
controls, 6 for the card)

With the chip filling every number (only when each app lets the person copy it, **unverified**
for Thai bank apps): steps 3, 4 and 5 are chip and check, 2 each, so
`Taps: 16 · Fields: 0 · Gestures: 0 · App switches: 14`.

The "before" figure PR B compares against is J3 as `main` holds it then: card PR 2 adds the card's
own standalone check to it, so the before total is 43 plus that check's cost, which PR B reads
from `journeys.md` rather than this file.

What moved: the controls around the numbers go from 28 taps and 6 Back gestures (wallet tab,
card, Update balance, amount, AC, check or Save, holding row, value field) to 8 taps and no
gestures. The three holding values move from three keyboard fields to 15 digit keys on the pad.
That is why the typed total for the non-card steps (38) stays close to 43, and why the README's estimate of "~19 with
I11 alone" was too low: it took 4 taps off each holding but did not count the value's digits as
taps once they are typed on the pad. The docs update in PR B replaces the README's `~19` with
`44` (typed) and `16` (with the chip), and replaces the J3 line in the chart with 16.

## 6. Build plan

One order for both designs (this file and [credit-cards.md](credit-cards.md) list the same one):

1. **Session PR A** (below).
2. **Card PR 1**: the card engine, the migration and the importer.
3. **Card PR 2**: the card screens, the Demo's cards and the docs.
4. **Session PR B** (below), with its card tests and a card screenshot scene.
5. **Card PR 3**: a bank slip that pays a card bill.
6. **Session PR C** (below).

Each PR follows the repo's and the app's AGENTS.md (rule 9: Demo handler and fixture mock; rule 11:
user-flow docs).

### PR A: `feat(openjot): a balance check refuses a balance that moved since it was shown`

First in the shared order. It can land before or after #1338; when #1338 is already on `main`,
the untouched-pad rule re-applies its selection.

- `src-tauri/src/wallet.rs`: `expected_satang` and `counterpart_already_checked` as in section 1.
- `src/lib/types.ts`: `expectedSatang`, `counterpartAlreadyChecked`.
- `src/lib/demo/wallet.ts`: the same guard and the same counterpart re-anchor in
  `reconcileBalance`.
- `ReconcileSheet.svelte`: send `expectedSatang: computed` when `computed !== null`. On
  `balance_changed`, call a new `onStale` prop (WalletView reloads `get_wallets`), keep `expr`,
  and show `balanceChanged`. The `touched` flag and the untouched pad following the live
  `computed` (section 1). Nothing sends `counterpartAlreadyChecked` yet; PR B does.
- `src/lib/i18n.ts`: `balanceChanged` in English and Thai.
- Rust tests (in `wallet.rs`'s `mod tests`):
  - `reconcile_with_the_expected_balance_saves_as_before`
  - `reconcile_refuses_when_a_record_moved_the_balance_since_it_was_shown`: anchor 1,000, a
    later spending of 200, then a reconcile with `expected 1_000` → `balance_changed`, and the
    anchor and record counts have not changed.
  - `reconcile_refuses_an_expected_balance_on_a_slot_with_no_anchor`
  - `reconcile_without_an_expected_balance_keeps_the_old_behaviour`
  - `a_transfer_into_an_already_checked_wallet_reanchors_it_at_its_balance_before_the_transfer`:
    KBank anchored at 10,000 today; SCB checked lower, explained as a transfer to KBank with the
    flag → KBank still computes 10,000, SCB at its typed value, one transfer record.
  - `without_the_flag_a_transfer_moves_its_counterpart_as_before`
  - `the_flag_is_ignored_for_a_counterpart_with_no_anchor_and_for_spending`
- TS tests (`tests/unit/demo-wallet.test.mjs`): `reconcile_balance refuses balance_changed and
  writes nothing`, `reconcile_balance with the expected balance saves`, and
  `reconcile_balance re-anchors an already checked transfer counterpart`. The untouched-pad rule
  lives in a pure helper, `reconcilePadValue(expr, touched, computed)` in
  `src/lib/reconcilePad.ts` (added to `tests/unit/coverage-scope.test.mjs`), tested by
  `tests/unit/reconcile-pad.test.mjs`: `an untouched pad follows the live balance`, `a touched
  pad keeps what was typed`, `equal is judged against the live balance`, and `the check key and
  = leave the pad untouched; digits, operators, AC and backspace touch it` (`padKeyTouches`).
  `computed` is the value the field shows: a card's field is the amount owed, so a card passes
  `−computed` (ADR 0020 section 5). PR A has no cards yet; card PR 1 adds that card handling to
  `reconcilePad.ts` (`fieldComputed(computed, isCard)`) with its own tests (credit-cards.md).
- No new command, so `HANDLED_COMMANDS` and the fixture's `handlers` stay as they are. The
  existing `reconcile_balance` mock ignores the new field.
- Docs: no user-flow cost changes. The ADR has already landed with this design.

### PR B: `feat(openjot): update every balance and holding in one session`

Waits for PR A, card PR 2, #1338 and #1341 to merge (card PR 1, before card PR 2, adds
`adjusts_since`).

**Engine:** `src-tauri/src/wallet.rs`: `adjustment_id` (the adjustment record takes it;
`adjustment_id_taken` when a record has it) and `counterpart_adjustment_ids`, shrinking the listed
counterpart adjustments (section 1). `src/lib/types.ts`: `adjustmentId`,
`counterpartAdjustmentIds`. `src/lib/demo/wallet.ts`: the same in the Demo's `reconcileBalance`.
Rust tests in `wallet.rs`'s `mod tests`:

- `a_transfer_from_an_already_checked_wallet_shrinks_the_adjustment_its_step_wrote` (KBank
  checked 5,000 lower as spending with an `adjustment_id`; SCB +5,000 as a transfer from KBank
  with the flag and that id: no spending left, one transfer, KBank and SCB at their typed values)
- `a_transfer_into_an_already_checked_wallet_shrinks_the_income_adjustment_its_step_wrote`
- `a_transfer_never_shrinks_an_adjustment_the_session_did_not_write` (a morning check records a
  real 300 purchase on KBank; an evening check of KBank writes no record; SCB +5,000 as a
  transfer from KBank with the flag and no ids: the 300 stays)
- `the_counterparts_adjustments_shrink_oldest_first_by_at_most_the_transfer` (two listed records
  of 3,000 and 4,000, a transfer of 5,000: the first deleted, the second 2,000)
- `the_counterparts_adjustment_shrinks_by_the_transfer_and_stays_when_larger`
- `the_counterparts_adjustment_with_a_debt_is_never_shrunk`
- `a_listed_id_that_is_an_earlier_days_or_a_transfer_adjustment_or_on_another_slot_is_left_alone`
- `reconcile_refuses_an_adjustment_id_already_taken` (nothing written)

**`src/lib/balanceSession.ts`** (new, pure except for the storage helpers, in the style of
`walletSort.ts`):

```ts
export const BALANCE_SESSION_KEY = "openjot_balance_session";
export const FEED_FRESH_DAYS = 7;
export const REOPEN_WITHIN_MS = 30 * 60 * 1000; // used by PR C

export type SessionItem =
  | { key: string; kind: "slot"; accountId: string; pocketId: string | null }
  | { key: string; kind: "holding"; accountId: string; holdingId: string };

export type StepOutcome = "updated" | "checked" | "skipped" | "gone";

export interface BalanceSession {
  version: 1;
  localDate: string;          // YYYY-MM-DD when the session started
  startedAt: string;          // ISO instant
  touchedAt: string;          // ISO instant of the last action
  startTotalSatang: number;   // payload.totalAssetsSatang at the start
  keys: string[];             // fixed at the start
  cursor: number;             // 0..keys.length; keys.length is the end
  outcomes: Record<string, StepOutcome>;
  adjustmentIds: Record<string, string[]>; // ids of the spending or income adjustments each key's saves wrote
  returnToSummary: boolean;   // the current step was opened from the summary
}

export type SessionAction =
  | { type: "saved"; outcome: "updated" | "checked"; adjustmentId: string | null; at: string }
  | { type: "skip"; at: string }
  | { type: "back"; at: string }
  | { type: "goto"; key: string; at: string }
  | { type: "resolve"; presentKeys: readonly string[]; at: string };

export function slotKey(accountId: string, pocketId: string | null): string;
export function holdingKey(holdingId: string): string;
export function sessionItems(
  payload: WalletsPayload,
  sort: { mode: WalletSortMode; customOrder: readonly string[]; lang: "en" | "th" },
  now: Date
): SessionItem[];
export function startSession(items: readonly SessionItem[], payload: WalletsPayload, now: Date): BalanceSession;
export function reduceSession(session: BalanceSession, action: SessionAction): BalanceSession;
export function currentKey(session: BalanceSession): string | null; // null at the end
export function itemForKey(key: string, payload: WalletsPayload): SessionItem | null;
export function startValue(item: SessionItem, payload: WalletsPayload): number | null; // signed
export function stepOutcome(liveSatang: number | null, sentSatang: number): "updated" | "checked"; // signed
export function counterpartChecked(session: BalanceSession, accountId: string, pocketId: string | null): boolean;
export function counterpartAdjustments(session: BalanceSession, accountId: string, pocketId: string | null): string[];
export function endsQuietly(session: BalanceSession): boolean; // finished, nothing skipped or gone
export function sessionSummary(session: BalanceSession, payload: WalletsPayload): {
  updated: number; checked: number; skipped: number; gone: number;
  totalChangeSatang: number; skippedKeys: string[];
};
export function heroAction(
  items: readonly SessionItem[],
  stored: BalanceSession | null
): { kind: "start"; count: number } | { kind: "continue"; position: number; total: number } | null;
export function loadSession(now: Date, storage?: Storage | null): BalanceSession | null;
export function saveSession(session: BalanceSession, storage?: Storage | null): void;
export function clearSession(storage?: Storage | null): void;
```

`reduceSession` rules: `saved` sets the current key's outcome, except that a `checked` save never
turns an `updated` key back to `checked` (after Back, an unchanged check keeps the key `updated`, so
its stored ids are still sent and its earlier difference can still shrink). It appends a non-null `adjustmentId`
to that key's `adjustmentIds`, and moves to the next key that is not `gone`. `skip` does the same with `skipped`, unless the key is already `updated` or
`checked`. `back` moves to the previous key that is not `gone`, and does nothing on the first
key. `goto` moves to that key and sets `returnToSummary`. While `returnToSummary` is set,
`saved`, `skip` and `back` move the cursor to `keys.length` (the summary) and clear it.
`counterpartChecked` is true when that slot's key is `updated` or `checked`.
`counterpartAdjustments` returns that slot's stored ids when its key is `updated`, else `[]`. `resolve` marks each key that is missing from `presentKeys` as
`gone` and moves the cursor past `gone` keys; when `returnToSummary` is set and the current key
is `gone`, it moves the cursor to `keys.length` (the summary) and clears it, never to the next
step. Every action sets `touchedAt`. The reducer never
mutates its input.

**`tests/unit/balance-session.test.mjs`** (new; also add the module to
`tests/unit/coverage-scope.test.mjs`):

- `sessionItems walks wallets in the saved sort order`, once for each mode, including `custom`
- `sessionItems walks card wallets first, each group in the saved order`
- `sessionItems keeps a card with no balance`
- `sessionItems puts the main slot, then pockets, then holdings inside a wallet`
- `sessionItems leaves out an investment app's unused cash slot`
- `sessionItems leaves out archived pockets and sold-out holdings`
- `sessionItems leaves out a holding priced by the feed in the last 7 days and keeps an older one`
- `sessionItems keeps a slot with no balance and a holding with no value`
- `sessionItems returns nothing for an empty payload`
- `stepOutcome is checked for an equal value, updated for a different or first value`
- `startValue and stepOutcome use a card's signed balance` (owing 12,450: start −1_245_000; sent
  −1_245_000 is `checked`, −1_300_000 is `updated`)
- `counterpartChecked is true only for an updated or checked slot`
- `saved stores the step's adjustment id; counterpartAdjustments returns a slot's ids only while it is updated`
- `saved and skip move to the next key; skip keeps an earlier saved outcome`
- `a checked save after Back keeps an updated key updated, so its adjustment ids are still returned`
- `back passes over gone keys and stops at the first`
- `goto from the end reopens a skipped key`
- `saving, skipping or going back on a step opened from the summary returns to the summary`
- `resolve marks missing keys gone and moves past them`
- `a step opened from the summary that is gone returns to the summary, not the next step`
- `endsQuietly is true only when finished with nothing skipped or gone`
- `sessionSummary counts outcomes and the total change`
- `heroAction offers continue for today's unfinished session, start otherwise, nothing for no items`
- `loadSession drops another day's session, a finished one, a malformed one and a wrong version`
- `the reducer never mutates its input`

**UI:**

- `src/lib/components/BalanceSession.svelte` (new): the controller. It is mounted by
  `WalletView`, holds the `BalanceSession`, saves it after every action, dispatches `resolve` at
  every step start, reloads `get_wallets` after each save and on `visibilitychange`, and renders
  inside `{#key currentKey}`: `ReconcileSheet` in session mode, `SessionHoldingStep`, or the
  summary.
- `ReconcileSheet.svelte`: the optional prop
  `session?: { position: number; total: number; onSkip: () => void; onBack: (() => void) | null; onQuit: () => void; counterpartChecked: (accountId: string, pocketId: string | null) => boolean; counterpartAdjustments: (accountId: string, pocketId: string | null) => string[] }`
  and `onSaved(next, outcome, adjustmentId)`, with the behaviour in section 3. The controller binds
  `counterpartChecked` and `counterpartAdjustments` to the `balanceSession.ts` functions of those
  names; the sheet calls them with the transfer's counterpart to decide
  `counterpartAlreadyChecked` and `counterpartAdjustmentIds`.
- `src/lib/components/SessionHoldingStep.svelte` (new): section 3's holding step.
- `WalletView.svelte`: the hero button (`heroAction`), mounting the session, and the session's
  place in the Back handler chain (the pad claims Back first, then the session quits).
- `src/lib/i18n.ts`: `updateBalances`, `continueSession` ("Continue ({n} of {total})"),
  `skip`, `sessionDone`, `sessionSummaryLine`, `unitsChanged`, `valueFromCheck`,
  `valueFromBuy`, `valueFromFeed`, in English and Thai.
- New `data-*` hooks, unique on the page (AGENTS.md rule 9): `data-session-start`,
  `data-session-skip`, `data-session-back`, `data-session-quit`, `data-session-units`,
  `data-session-done`.

**Demo and fixture:** no new command. The session calls `get_wallets`, `reconcile_guess`,
`list_debts`, `reconcile_balance` and `update_holding`, which all have a Demo case and a fixture
mock already (`fixture.mjs:765-834`). Walk the session once in the Demo build as well. The
fixture's wallets payload for the session scenes includes an enabled card wallet with a negative
balance (card PR 1 already gave every payload `owedSatang`).

**Card tests** (`tests/unit/demo-wallet.test.mjs`): `a Demo session step on card_ktc saves the
signed balance`, `a card step explained as a transfer from an already checked bank leaves the bank
where it was`, `a transfer from an already checked bank shrinks the spending adjustment that
bank's step wrote`, and `a transfer with no ids shrinks nothing`.

**Screenshot scenes** (`tests/screenshots/scenes.mjs`; add baselines for the new scenes only,
never regenerate existing ones):

- `wallet-session-button`: the hero with Update balances
- `wallet-session-slot`: step 1, a bank's main slot, the pad open with the old value selected
- `wallet-session-difference`: the same step with a new value typed and the difference line
  showing
- `wallet-session-holding`: a holding step
- `wallet-session-summary`: the end with one item skipped
- `wallet-session-thai`: `wallet-session-slot` in Thai
- `wallet-session-card`: the first step on the Demo's `card_ktc`, asking for the amount owed

**Docs (rule 11), in the same PR:**

- `wallets.md`: new rows for "Start a balance session", "A session step (slot)", "A session step
  (holding)", "Skip / Back in a session" and "Continue a session", each with `file:line`.
  Rewrite the monthly session table with the session's counts. Delete the "A batch Update
  balances sheet" idea and the "No batch update" friction line.
- `journeys.md`: rewrite J3's steps and totals as in section 5, and delete idea 1 (Balance
  session).
- `README.md`: the J3 row and the chart's J3 values (the bar stays as `main`'s figure after card
  PR 2, the line becomes 16 with the chip, and the table says 44 typed and 16 with the chip),
  and delete I11 from the ideas list.
- Proof (root rule 14): walk the session in the Demo build at 360px and at 1280px, cards first.
  Read the anchors back on the Wallet tab. To move a balance while a step is open without
  reloading, run this in the page (Playwright `page.evaluate`, or the browser console; the same
  call works in the Android app through `chrome://inspect`, because both expose
  `__TAURI_INTERNALS__.invoke`):

  ```js
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time
  await window.__TAURI_INTERNALS__.invoke("save_record", {
    input: { kind: "spending", amountSatang: 20000, localDate: today, accountId: "kbank", tagIds: [] },
  });
  document.dispatchEvent(new Event("visibilitychange"));
  ```

  With the KBank step open and untouched, the pad must then show the old value less 200 ฿,
  selected, and the check key must save `checked` with no record. Run it again after typing a
  value but **without** the `visibilitychange` line, press the check key, and the step must show
  `balanceChanged`, keep the typed value, and save on the next press.

### PR C: `feat(openjot): reopen an unfinished balance session after the app restarts`

After PR B.

- `balanceSession.ts`: `shouldReopen(session: BalanceSession | null, now: Date): boolean`, true
  when the stored session is today's, unfinished, and `touchedAt` is within `REOPEN_WITHIN_MS`.
- `+page.svelte`: after the launch shot, when `shouldReopen` is true, switch to the Wallet tab
  and open the session on its current step.
- Tests: `shouldReopen is true within 30 minutes of the last action, false after, false for a
  finished or yesterday's session`.
- Proof on the `Pixel_API_34` emulator (AGENTS.md "On-device proof"): open a step, switch to
  Chrome, kill the app process (`adb shell am kill`), return, and see the same step open. If it
  cannot run, report it as `inconclusive`.
- Docs: J3's note on the WebView kill in `journeys.md` (bottleneck 1) changes to say that the
  session reopens on its own.

## Choices the lead made (2026-12-07; the owner may override)

1. **Is the Cash wallet, or a slot with no balance yet, part of the monthly session?** Default:
   yes, both, in their place in the list. Skip is one tap, and a slot with no balance is what
   the hero already asks for.
2. **Should a holding priced by the feed in the last 7 days be left out?** Default: yes. The feed
   values it, and a typed value would lose to the next feed price anyway.
3. **Should card wallets come before the saved wallet order?** Default: yes. A card's
   difference is usually an unrecorded bill payment from a bank; asking the card first lets that
   bank's own step show the moved balance, and `counterpartAlreadyChecked` covers the rest.
4. **Should the untouched pad follow the live balance in the single-slot sheet too, not only in a
   session?** Default: yes. The stale-value bug is the same there, and one rule in one helper is
   simpler than two.
