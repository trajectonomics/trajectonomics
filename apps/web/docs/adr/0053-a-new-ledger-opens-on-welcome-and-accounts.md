---
status: accepted
---

# A new ledger opens on Welcome and Accounts

Issue #1092's first two screens arrive on the Dashboard. [ADR 0050](0050-the-dashboard-creates-the-ledger-on-a-persons-click.md)
gave the server a no-ledger Snapshot and the `create-ledger` Edit, and
[ADR 0052](0052-the-dashboard-adds-and-closes-accounts.md) gave the page `add-accounts`. This record
decides where a person meets them: the two Start screens, and the one routing rule that guards every page.

## Decision

- **Two pages, under `/start/`.** `/start/` is Welcome: the product's one sentence, the three steps, a
  Start button that runs `create-ledger`, and the path of the ledger it will make. `/start/accounts/` is
  Accounts: the CLI's net worth as its focus point, one ✓ row per open account, and the Have and Owe tiles
  that open one account's form. Add sends one `add-accounts` Edit at the Snapshot's As-of date. The step bar
  is Accounts, Plan, Done; `/plans/new/` is unchanged.
- **One routing rule, `startRedirect`, around every page.** With no ledger it sends every route to
  `/start/`, whatever the address, and it ignores whether Edits are shown, because the path is the only way
  to make one. Accounts in the ledger with no plans makes a Welcome visit continue to `/start/accounts/`,
  and makes `/` bounce there once per visit (a memory flag, set once Accounts is shown). Once there is an
  account or a plan, the Start screens leave the visit where it is. A page that cannot write (the Demo, the
  hosted Demo, `vite preview`) keeps its own state: it never redirects, and its Start controls are drawn
  switched off and say so.
- **Every figure is the CLI's.** The net worth figure and the ✓ rows are read from `report networth`'s rows
  and totals in the Snapshot, unchanged; an account without a row shows no amount, and a total is never
  summed here. A refused add is the CLI's own error envelope, placed at the field the built document's path
  names, row 1 of `document.accounts` (Opening balances is row 0, [ADR 0052](0052-the-dashboard-adds-and-closes-accounts.md)).
- **The Check in dead end leads to Accounts.** When no account is open, Check in says "Add your accounts
  first." and links to `/start/accounts/`; the plan link it already had stays behind its MVP gate.

## Considered options

- **A modal over the Dashboard on first run.** Rejected: the page under it would still need a routing rule,
  the address would not say where the person is, and a reload would lose the screen.
- **Redirect `/start/` to Home once a plan exists.** Partly kept: with no ledger, Welcome is where a visit
  starts, and `/start/` stays there. With a ledger and no plan, `/start/` goes to Accounts; once there is a
  plan it goes Home. Nothing loops, because Accounts is only ever sent on from Welcome.

## Consequences

- The root layout gains the gate (and keeps its footer, moved to `ShellFooter` unchanged). Any later
  Start screen (the checklist, the dead ends) joins the same two paths and the same rule.
- The hosted Demo draws Welcome and Accounts with their controls switched off by the one fence: the Start
  button and Add carry the fence's title, and no click sends a request.
- The title `/` shows under `ONE_PLAN_MVP` is unaffected; the tab titles of the two new pages are
  "Welcome" and "Accounts" in `other-titles.ts`.
