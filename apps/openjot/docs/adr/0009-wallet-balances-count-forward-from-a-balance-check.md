---
status: accepted
---

# Wallet balances count forward from a balance check

OpenJot now has Wallets. A Wallet is one money app or bank the person uses, stored as a row of
the existing `accounts` table. A Pocket is a named sub-group inside a Wallet; money in no pocket
is the Wallet's main part. Above the ledger, the person wants to see how much each Wallet and
Pocket holds right now, and the total across all of them.

The app cannot know that balance from records alone. People start using OpenJot with money that
was already there, and they get paid in cash, spend from a card, or move money in ways no slip
describes. A ledger that begins at zero would report a wrong balance for every existing install.

## Decision

A balance belongs to a slot, `(account_id, pocket_id)`, where a `NULL` pocket is the Wallet's
main part. The person checks a slot: "on `<local_date>`, at `<set_at>`, this slot held X". That
check is a **Balance anchor**, stored append-only in `balance_anchors`. The latest `set_at` per
slot wins, and the slot's balance is the anchor's amount carried forward through the records
that came after it:

- spending from the slot is subtracted;
- income into the slot is added (whether or not it counts as income);
- a transfer subtracts from its source slot and adds to its target slot; a `NULL` account on
  either side is money from or to outside the app.

Records dated after the anchor's date always count. A record dated on the anchor's date counts
only when its `created_at` is later than the anchor's `set_at`, compared as parsed instants
rather than strings, because the two stamps may carry different UTC offsets. A record counts
only once its own local date has arrived: a future-dated record starts moving the slot on its
day, not before it.

Card statement lines are not wallet movements until cards are modelled. A record imported from
a card PDF (`source = 'pdf_statement'`) may name the bank whose card it is, but the money left
the card, not that bank account, so the line is left out of every slot's balance.

With no anchor a slot's balance is `NULL` (unknown), never 0. A Wallet's balance is the sum of
its known non-archived slots, and `isComplete` is false when any of them is unknown. Total assets
sums the known Wallet balances. `unsetCount` counts the Wallets that are not complete.

A pocket is created with an anchor of 0, so its balance starts known. A pocket can be archived
only while its balance is 0 or unknown. A record may still point at an archived pocket; that
slot is excluded from the Wallet's sum.

`reconcile_balance` sets a slot's true balance. When the person enters an amount that differs
from the computed balance, they choose what explains the difference: spending, income, or a
transfer, with an optional category, counterpart and note. The app writes that adjustment
record and then an anchor at the confirmed amount whose `set_at` is strictly after the record's
`created_at`, in one SQLite transaction, so the adjustment is not counted a second time. When a
slot has no anchor yet, the first check writes the anchor only and ignores any resolution: there
is no history to adjust.

An income record may carry `counts_as_income = 0`: a friend paying the person back raises the
Wallet balance but is not income. Every income total in analytics (Home, remaining, Summary,
Compare and the income category and tag breakdowns) leaves those records out. Spending and
transfer records always store 1.

## Why not a running stored balance

A stored balance is a cache that every write path must update: `save_record`, slip import,
statement import, recurring posting, deletes, edits and restores. Every path that forgets, or
runs twice, or fails halfway, leaves a number that no longer matches the ledger, and there is no
way to tell which one is right. Deriving the balance from the latest anchor and the records
after it needs only one writer per balance check, keeps the anchor history, and can always be
recomputed. A wrong anchor can be corrected by checking again; a wrong running balance has no
source of truth to repair from.

The cost is that a Wallet's balance needs the anchor plus every record since it. The app has
one person's ledger and an index on the slot, so that is cheap, and the alternative's failure
mode is worse.

## The same-day rule, and its known limit

`local_date` alone is not enough to place a record against a check made earlier that day: a
lunch receipt and a balance check at 14:00 share a date. So a same-day record counts only when
it was created after the check. The check's amount is assumed to include everything that
existed when it was made. A recurring posting is stamped the start of its due day in the phone's
local offset (for example `2026-12-09T00:00:00+07:00`), not the time it was posted: a check made on
that day already reflects the rent, and two phones that post the same rule stamp one value.

The known limit: a same-day slip imported *after* the check counts even if the purchase
actually happened *before* the check, because the app only has `created_at` as its knowledge
time. The check was made before the slip existed in OpenJot, so the app cannot know the slip is
already inside the checked amount; counting it would double-count it, and not counting it
would require trusting an import time that may be wrong. Counting it is the consistent choice.
The visible effect is that a Wallet's balance can drop after importing a slip for a purchase
that the earlier check already included. A later check corrects it.
