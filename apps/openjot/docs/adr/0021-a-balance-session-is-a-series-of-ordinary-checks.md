---
status: accepted
---

# A balance session is a series of ordinary checks

Once a month the person reads every bank, e-wallet and broker app and types what each one shows
(journey J3 in [`docs/user-flows/journeys.md`](../user-flows/journeys.md)). Today that is one
wallet sheet, one balance sheet and one close per slot. Issue #1342 (idea I11) asks for one sheet
that walks every wallet and holding in turn. The issue suggested a batch reconcile in the engine.
This ADR decides against a batch write. The flow, the edge cases, the tap count and the build
plan are in [`docs/design/balance-session.md`](../design/balance-session.md).

## Decision

A **balance session** is a client-side walk over the Wallet tab's slots and holdings. Each step
that the person confirms is saved at once by the command that already saves it:

- a slot step calls `reconcile_balance`, the same balance check as
  [ADR 0009](0009-wallet-balances-count-forward-from-a-balance-check.md), with the same
  resolution, paybacks and errors;
- a holding step calls `update_holding`, the same holding check as
  [ADR 0014](0014-investments-are-holdings-valued-from-their-newest-price.md).

There is no batch command and no session table. The engine never learns that a session exists:
the records, anchors and holding checks a session writes are exactly the ones the single-slot
sheets write, and every figure stays derived from them.

`reconcile_balance` gains two optional fields in session PR A, and two more in session PR B:

- `expectedSatang`: the computed balance the person was shown (signed, so a card's is negative
  when money is owed, ADR 0020). When it is present and the slot's computed balance is now
  different, or the slot now has no computed balance, the command writes nothing and fails with
  `balance_changed`. Both the session and `ReconcileSheet` send it.
- `counterpartAlreadyChecked`: when true and the difference is explained as a transfer with a
  counterpart slot that has an anchor, the same transaction writes a new anchor on that
  counterpart at its computed balance from before the transfer, dated the check's day and set
  after the transfer record. The session sets it when the counterpart's step is already
  `updated` or `checked` in this session, so a balance the person just confirmed does not move.
  From card PR 1 that anchor is a kept anchor (ADR 0020 section 5): it moves neither the
  counterpart's "last checked" nor the start of its next check's window.
- `adjustmentId` (PR B): the id the check's adjustment record takes, chosen by the client. A
  record that already has that id refuses the check with `adjustment_id_taken`, and nothing is
  written.
- `counterpartAdjustmentIds` (PR B): the ids of the spending or income adjustments that this
  session's own steps wrote on the counterpart slot today, each step `updated`. With a transfer,
  the same transaction shrinks those records, oldest first, by the transfer's amount in all, and
  deletes each one at 0, so the counterpart's earlier explanation does not stay beside the
  transfer. Only a listed record is touched, and only while it is still a check adjustment
  (`adjusts_since` set, ADR 0020) on that slot, dated the check's day, of the kind the transfer
  undoes. A record with debt links is never shrunk or deleted (ADR 0020 section 5).

Absent, each field leaves the command as it was.

The session's own state (which items, in what order, which step is current, what each step's
outcome was) is a per-device convenience kept in the WebView's localStorage under
`openjot_balance_session`. Losing it loses nothing that was saved.

## Why not one batch write

- **Each check is already atomic.** ADR 0009 anchors each slot on its own, and a check explained
  as spending or income touches only its slot. A check explained as a transfer also moves the
  counterpart slot; that is the one dependency between steps, and it is handled per step: the
  session walks card wallets first (a bill payment moves a bank before the bank is asked), and
  `counterpartAlreadyChecked` re-anchors a counterpart already confirmed. An all-or-nothing batch
  would give no money guarantee beyond that.
- **Partial progress must survive.** The person leaves OpenJot for a bank app at every step, and
  Android can kill the WebView while they are away (J3's friction note). With per-step writes,
  a kill or a quit loses at most the step on screen. With a batch held in the client until the
  end, it loses the whole month's typing.
- **A difference needs a decision on that step.** A changed balance is explained as spending,
  income, a transfer (with a counterpart) or a payback (ADR 0013, ADR 0015). That choice belongs
  next to the number that caused it. A batch would push every explanation to one summary screen
  far from the number, or hide them behind defaults.
- **The Demo, the screenshot fixture and the errors stay as they are.** `reconcile_balance` and
  `update_holding` already have Demo handlers and fixture mocks (apps/openjot AGENTS.md rule 9),
  and the sheet already maps their error codes. A batch would need a second validator for the
  same rules and a way to report which item in the list failed.

The cost is that a session of six items is six round trips to SQLite. On one person's ledger
each one is a few milliseconds.

## Why the counterpart's adjustment shrinks

Re-anchoring keeps a confirmed counterpart's balance, but not its explanation. KBank is checked
first, 5,000 lower, and saved as spending. SCB is then 5,000 higher, explained as a transfer from
KBank. Without more, KBank keeps 5,000 of spending that was really the move to SCB, and the
month's spending is 5,000 too high. A visible hint was rejected: the person would have to find
that "Balance adjustment" record and edit it by hand, the work the session exists to save.

The shrink touches only records this session's own counterpart step wrote, named by id. A search
for "the newest same-day adjustment" was rejected: a morning check can record a real 300 purchase
on KBank; in the evening session KBank is `checked` with no record, because the 5,000 move was
already imported as a slip; and SCB explained as a transfer from KBank would then delete the
morning's real purchase. With ids, an evening step that wrote nothing sends none, and nothing
shrinks. Each listed record is dated the check's day and created before the counterpart's anchor,
so no balance moves, and a record with debt links is never touched, because a delete would cascade
its debts away (`debts.rs:167`). It lands in session PR B: PR A comes before `adjusts_since`
exists (card PR 1), and nothing sends the ids until PR B. The rules are in
[`docs/design/balance-session.md`](../design/balance-session.md) section 1.

## Why `expectedSatang`

The person returns from the bank app, and OpenJot's gallery scan can import a slip for the same
account on resume. The slot's computed balance then moves while the step is open. Until the
person types, the pad follows the live balance, so an untouched check confirms it. After they
type, without a guard the engine adjusts against the new computed balance. It writes a different amount from
the difference the person saw, or, when the sign flips, it refuses the resolution with
`resolution_kind_invalid`, which the person cannot act on. With the guard the step reloads,
shows the new old value and difference, keeps what the person typed, and asks for the check
key again. What the person confirmed is what is written.

A holding check needs no guard: it states an absolute value, not a difference.

## Consequences

- A credit card (#1345, ADR 0020) is a slot with a signed balance, negative when owed. The
  session compares signed balances, sends the signed `expectedSatang`, and hands the step to
  `ReconcileSheet`'s card mode, which asks for the amount owed. Cards are walked first.
- A future "update all" screen of a different shape (a grid of fields, a screenshot read by
  OCR, #1343) is still a series of the same per-slot calls, and it keeps this ADR's guard.
- Undo for a session (#1348) is per step, the same as undo for one balance check.
