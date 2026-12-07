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

`reconcile_balance` gains one optional field, `expectedSatang`: the computed balance the person
was shown. When it is present and the slot's computed balance is now different, or the slot
now has no computed balance, the command writes nothing and fails with `balance_changed`. When
it is absent the command behaves as before. Both the session and `ReconcileSheet` send it.

The session's own state (which items, in what order, which step is current, what each step's
outcome was) is a per-device convenience kept in the WebView's localStorage under
`openjot_balance_session`. Losing it loses nothing that was saved.

## Why not one batch write

- **Each check is already atomic, and the checks are independent.** ADR 0009 anchors each slot
  on its own. KBank's balance being right does not depend on SCB's. An all-or-nothing batch
  gives no money guarantee that the per-slot transactions do not already give.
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

## Why `expectedSatang`

The person returns from the bank app, and OpenJot's gallery scan can import a slip for the same
account on resume. The slot's computed balance then moves while the step is open. Without a
guard the engine adjusts against the new computed balance. It writes a different amount from
the difference the person saw, or, when the sign flips, it refuses the resolution with
`resolution_kind_invalid`, which the person cannot act on. With the guard the step reloads,
shows the new old value and difference, keeps what the person typed, and asks for the check
key again. What the person confirmed is what is written.

A holding check needs no guard: it states an absolute value, not a difference.

## Consequences

- A credit card joins the session as soon as it is a wallet slot (#1345). The session never
  reads the sign of a difference itself. It hands the step to `ReconcileSheet`, so whatever
  card rules #1345 gives that sheet, the session follows.
- A future "update all" screen of a different shape (a grid of fields, a screenshot read by
  OCR, #1343) is still a series of the same per-slot calls, and it keeps this ADR's guard.
- Undo for a session (#1348) is per step, the same as undo for one balance check.
