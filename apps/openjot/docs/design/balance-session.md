# Balance update session (I11, #1342): design

The engine decision is [ADR 0021](../adr/0021-a-balance-session-is-a-series-of-ordinary-checks.md):
a session is a series of ordinary balance checks and holding checks, each saved when the person
confirms it. This file holds what an implementer builds to: the items and their order, each
step, the edge cases, the tap count, and the PRs with their tests.

Builds on #1338 (the old value opens selected, so the first digit replaces it) and #1341 (the
"Use ฿N?" clipboard chip inside `Numpad.svelte`). The session gets both because every step uses
the same pad. Credit cards (#1345) join without a redesign (see "A credit card, later").

Code read for this design: `src-tauri/src/wallet.rs:1529-1788` (`reconcile_balance`),
`src-tauri/src/holdings.rs:1114-1151` (`update_holding`), `ReconcileSheet.svelte`,
`HoldingSheet.svelte:130-176`, `WalletView.svelte`, `src/lib/walletSort.ts`, `src/lib/api.ts`,
`src/lib/types.ts:47-190`, `src/lib/demo/wallet.ts:824`, `tests/screenshots/fixture.mjs:765-834`.

## 1. Engine

No new command. Two existing commands do the writes:

| Step | Command | Writes |
|---|---|---|
| Slot (a wallet's main slot or a pocket) | `reconcile_balance` (`api.reconcileBalance`) | ADR 0009's anchor, plus an adjustment or payback record when the balance differs |
| Holding | `update_holding` (`api.updateHolding`) | ADR 0014's holding check |

One change to `reconcile_balance`: the optional guard `expectedSatang`.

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
}
```

`api.reconcileBalance` keeps its signature. The Demo's `reconcileBalance`
(`src/lib/demo/wallet.ts:824`) applies the same guard. `ReconcileSheet` sends
`expectedSatang: computed` whenever `computed !== null` (on its own and in a session), and maps
`balance_changed` to the new i18n key `balanceChanged`: "A new record changed this balance.
Check the difference, then save again."

Error codes a step can show, all existing except the first:

| Code | When | The step |
|---|---|---|
| `balance_changed` | the slot's computed balance moved since the step showed it | reloads the wallets, keeps the typed value, shows the new difference and `balanceChanged`, waits for the check key |
| `negative_balance` | `actualSatang < 0` | stays and shows the message. The pad clamps to 0 today, so this is the engine's backstop |
| `resolution_required`, `resolution_kind_invalid` | the explanation does not match the difference's sign | stays and shows the message. With the guard this happens only on a client bug |
| `invalid_payback`, `paybacks_exceed_difference`, `unknown_debt` | as in `ReconcileSheet` | the same |
| `unknown_holding`, `units_invalid`, `amount_invalid` | `update_holding` | stays and shows the message. `unknown_holding` marks the step `gone` |

## 2. Items and order

Items are worked out once, when the session starts, by `sessionItems` in `src/lib/balanceSession.ts`
from the `WalletsPayload` that `WalletView` already holds:

1. Wallets in the Wallet tab's order: `sortWallets(payload.wallets, mode, customOrder, lang)`
   with the saved mode and order (`loadWalletSortMode`, `loadWalletOrder`). The list already
   holds only listed wallets, so hidden and never-used wallets are not walked.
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
  - value equal to the old one → `reconcileBalance` with no resolution. That writes an anchor at
    the same amount, the sheet's existing "mark as checked" (wallets.md row 20). Outcome
    `checked`. Then the next step.
  - value different → `reconcileBalance` with the summary line's explanation (or what the
    person chose in the full controls) and `expectedSatang`. Outcome `updated`. Then the next
    step.
  - a first balance (no old value) → `reconcileBalance` with no resolution and no
    `expectedSatang`, as the sheet does today. Outcome `updated`.
- In session mode the sheet calls `onSaved(next, outcome)` and does **not** call `onClose`. The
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

## 4. Edge cases

| Case | Behaviour |
|---|---|
| Zero items | The Update balances button is hidden. |
| One item | The same flow with `1 / 1`. No Back. The end rules apply. |
| A skipped item | Nothing written. Listed on the summary, where a tap goes back to it. |
| Value equal to the old one | Slot: an anchor at the same amount (`checked`, no record). Holding: a check with `valueSatang: null` (`checked`, the value keeps deriving). |
| Typed 0 on a slot | Saved. A real 0 is an emptied wallet (`allowZero`, as `ReconcileSheet` does today). |
| Typed 0 on a holding | The check key is disabled. Units changed? opens `HoldingSheet`. |
| Negative | The pad cannot make one. The engine refuses `negative_balance`, and the step stays with the message. |
| A slip import moves the slot while its step is open | The controller reloads `get_wallets` after every save and when the page becomes visible again (`visibilitychange`). The difference line then follows the live `computed`. If the reload lost the race, `expectedSatang` makes the engine refuse `balance_changed`, and the step reloads, keeps the typed value and asks again. |
| A slot or holding disappears mid-session (a wallet removed, a holding removed through Units changed?) | At step start its key is not in the payload: outcome `gone`, passed over by the walk and by Back, and counted on the summary. |
| A new wallet or holding appears mid-session | Not added. It joins the next session. |
| The WebView is killed mid-session | Saved steps are in SQLite. The session state is in localStorage (`openjot_balance_session`, written after every action). On return, the hero offers Continue at the current step. PR C also reopens it on its own after a cold start within 30 minutes of the last action. |
| The session spans midnight | Each save uses `todayYmd()` at save time, as the sheet does. A stored session whose `localDate` is not today is discarded on load. What it saved stays. |
| A malformed or old-version stored session | Read as none (`loadSession` returns `null`). |
| A credit card, later | See below. |

### A credit card, later (#1345)

A card is a wallet with a main slot whose balance is the amount owed. `sessionItems` takes it like
any listed wallet: no list of kinds lives in the session, so the card appears in the Wallet tab's
order with no change. The session never reads the sign of a difference. The explanation is
`ReconcileSheet`'s, so the card rules #1345 gives that sheet (owed up = card spending, owed down =
a bill payment transfer from a bank) apply in the session too. If #1345 lets an amount owed go
negative (an overpaid card), that is a change to `reconcile_balance`'s `negative_balance` rule
for card slots, and the session needs nothing more.

## 5. Tap count for J3

The J3 setup from `journeys.md`: three bank wallets (KBank, SCB, TrueMoney, one main slot each), a
credit card with no slot, and three holdings in a Thai-fund app, a US-stock app and a gold app.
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
4. The credit card: ⇄ the card app, ⇄ back. Still recorded nowhere (2 moves, 0 taps) until #1345.
5. For each holding: ⇄ the broker, ⇄ back. Five digit keys, then the check key (6). Three times: 18.
6. The last check closes the session with a notice. Nothing was skipped, so there is no Done.

`Taps: 38 · Fields: 0 · Gestures: 0 · App switches: 14`

With the chip filling every number (only when each app lets the person copy it, **unverified**
for Thai bank apps): steps 3 and 5 are chip and check, 2 each, so
`Taps: 14 · Fields: 0 · Gestures: 0 · App switches: 14`.

What moved: the controls around the numbers go from 28 taps and 6 Back gestures (wallet tab,
card, Update balance, amount, AC, check or Save, holding row, value field) to 8 taps and no
gestures. The three holding values move from three keyboard fields to 15 digit keys on the pad.
That is why the typed total (38) stays close to 43, and why the README's estimate of "~19 with
I11 alone" was too low: it took 4 taps off each holding but did not count the value's digits as
taps once they are typed on the pad. The docs update in PR B replaces the README's `~19` with
`38` (typed) and `14` (with the chip), replaces the J3 line in the chart with 38, and once #1345
ships adds 6 taps for the card's own step.

## 6. Build plan

Three PRs, in order. Each one follows the repo's and the app's AGENTS.md (rule 9: Demo handler and
fixture mock; rule 11: user-flow docs).

### PR A: `feat(openjot): a balance check refuses a balance that moved since it was shown`

Does not depend on #1338 or #1341.

- `src-tauri/src/wallet.rs`: `expected_satang` as in section 1.
- `src/lib/types.ts`: `expectedSatang`.
- `src/lib/demo/wallet.ts`: the same guard in `reconcileBalance`.
- `ReconcileSheet.svelte`: send `expectedSatang: computed` when `computed !== null`. On
  `balance_changed`, call a new `onStale` prop (WalletView reloads `get_wallets`), keep `expr`,
  and show `balanceChanged`.
- `src/lib/i18n.ts`: `balanceChanged` in English and Thai.
- Rust tests (in `wallet.rs`'s `mod tests`):
  - `reconcile_with_the_expected_balance_saves_as_before`
  - `reconcile_refuses_when_a_record_moved_the_balance_since_it_was_shown`: anchor 1,000, a
    later spending of 200, then a reconcile with `expected 1_000` → `balance_changed`, and the
    anchor and record counts have not changed.
  - `reconcile_refuses_an_expected_balance_on_a_slot_with_no_anchor`
  - `reconcile_without_an_expected_balance_keeps_the_old_behaviour`
- TS tests (`tests/unit/demo-wallet.test.mjs`): `reconcile_balance refuses balance_changed and
  writes nothing`, and `reconcile_balance with the expected balance saves`.
- No new command, so `HANDLED_COMMANDS` and the fixture's `handlers` stay as they are. The
  existing `reconcile_balance` mock ignores the new field.
- Docs: no user-flow cost changes. The ADR has already landed with this design.

### PR B: `feat(openjot): update every balance and holding in one session`

Waits for PR A, #1338 and #1341 to merge.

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
}

export type SessionAction =
  | { type: "saved"; outcome: "updated" | "checked"; at: string }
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
export function startValue(item: SessionItem, payload: WalletsPayload): number | null;
export function stepOutcome(startSatang: number | null, typedSatang: number): "updated" | "checked";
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

`reduceSession` rules: `saved` sets the current key's outcome and moves to the next key that is
not `gone`. `skip` does the same with `skipped`, unless the key is already `updated` or
`checked`. `back` moves to the previous key that is not `gone`, and does nothing on the first
key. `goto` moves to that key. `resolve` marks each key that is missing from `presentKeys` as
`gone` and moves the cursor past `gone` keys. Every action sets `touchedAt`. The reducer never
mutates its input.

**`tests/unit/balance-session.test.mjs`** (new; also add the module to
`tests/unit/coverage-scope.test.mjs`):

- `sessionItems walks wallets in the saved sort order`, once for each mode, including `custom`
- `sessionItems puts the main slot, then pockets, then holdings inside a wallet`
- `sessionItems leaves out an investment app's unused cash slot`
- `sessionItems leaves out archived pockets and sold-out holdings`
- `sessionItems leaves out a holding priced by the feed in the last 7 days and keeps an older one`
- `sessionItems keeps a slot with no balance and a holding with no value`
- `sessionItems returns nothing for an empty payload`
- `stepOutcome is checked for an equal value, updated for a different or first value`
- `saved and skip move to the next key; skip keeps an earlier saved outcome`
- `back passes over gone keys and stops at the first`
- `goto from the end reopens a skipped key`
- `resolve marks missing keys gone and moves past them`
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
  `session?: { position: number; total: number; onSkip: () => void; onBack: (() => void) | null; onQuit: () => void }`
  and `onSaved(next, outcome)`, with the behaviour in section 3.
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
mock already (`fixture.mjs:765-834`). Walk the session once in the Demo build as well.

**Screenshot scenes** (`tests/screenshots/scenes.mjs`; add baselines for the new scenes only,
never regenerate existing ones):

- `wallet-session-button`: the hero with Update balances
- `wallet-session-slot`: step 1, a bank's main slot, the pad open with the old value selected
- `wallet-session-difference`: the same step with a new value typed and the difference line
  showing
- `wallet-session-holding`: a holding step
- `wallet-session-summary`: the end with one item skipped
- `wallet-session-thai`: `wallet-session-slot` in Thai

**Docs (rule 11), in the same PR:**

- `wallets.md`: new rows for "Start a balance session", "A session step (slot)", "A session step
  (holding)", "Skip / Back in a session" and "Continue a session", each with `file:line`.
  Rewrite the monthly session table with the session's counts. Delete the "A batch Update
  balances sheet" idea and the "No batch update" friction line.
- `journeys.md`: rewrite J3's steps and totals as in section 5, and delete idea 1 (Balance
  session).
- `README.md`: the J3 row and the chart's J3 values (bar 43 stays as today's figure, the line
  becomes 14 with the chip, and the table says 38 typed and 14 with the chip), and delete I11
  from the ideas list.
- Proof (root rule 14): walk the session in the built app at 360px and at 1280px. Show a
  `balance_changed` retry by importing a slip in the Demo while a step is open, and an equal
  value giving `checked`. Read the anchors back on the Wallet tab.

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

## Owner questions (defaults in force; nothing blocks on them)

1. **Is the Cash wallet, or a slot with no balance yet, part of the monthly session?** Default:
   yes, both, in their place in the list. Skip is one tap, and a slot with no balance is what
   the hero already asks for.
2. **Should a holding priced by the feed in the last 7 days be left out?** Default: yes. The feed
   values it, and a typed value would lose to the next feed price anyway.
