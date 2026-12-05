---
status: accepted
---

# A wallet knows its account numbers by four digits

A K PLUS slip transfers money from `MR. Somchai J, KBank, xxx-x-x1111-x` to
`MR. SOMCHAI JAIDEE, KBank, xxx-x-x2222-x`. OpenJot imports it as a transfer from the KBank
wallet to Outside, because the parser's only self-transfer test is by name (ADR 0009 leaves a
`NULL` account on either side as outside). Account x2222 is the person's own MAKE by KBank
account: their MAKE slips print `SOMCHAI J xxx-x-x2222-x` as the sender. Importing a payment
slip from MAKE and a transfer to x2222 therefore means the app already knew both halves of the
move and still reported money leaving the person's wallets for good.

This is issue #1133 item 2, the known gap that slip import never sets `to_account_id`.

## Decision

OpenJot learns the last four digits of the person's own account numbers, per wallet, and uses
them to recognise a transfer into one of the person's other wallets.

### What is stored

`init_db` adds one table and two record columns, idempotently, in `add_own_bank_account_schema`:

```sql
CREATE TABLE IF NOT EXISTS own_bank_accounts (
    account_id   TEXT NOT NULL,
    last4        TEXT NOT NULL,
    pocket_id    TEXT,               -- NULL is the wallet's main slot
    seen_count   INTEGER NOT NULL DEFAULT 1,
    first_seen_at TEXT NOT NULL,
    taught_by_hand INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, last4)
);

ALTER TABLE records ADD COLUMN sender_acct_last4 TEXT;
ALTER TABLE records ADD COLUMN receiver_acct_last4 TEXT;
```

The record columns store what one slip showed. They are facts the person never edits, so a
re-parse and a later hand edit can both use them, and a slip imported before this feature can
be learned from after one re-parse.

`last4` is the last four digits of the **visible** digit run in a masked account:
`xxx-x-x2222-x` gives `2222`, `xxx-x-xxxxxx1028-x` gives `1028`. A masked account with fewer
than four visible digits (`xxx-x-xx722-9`) is still a party boundary, so the names before and
after it stay in order, but it gives no `last4` and teaches nothing.

### Learning

- Every non-slip record is ignored. Slips are the only evidence.
- A slip that is not marked incoming offers the **sender's** digits only when one of these
  says the slip is the person's own:
  - the sender's name matches `owner_names` (the parser's existing token matching);
  - the slip is a name self-transfer, meaning the printed sender and receiver name the same
    person;
  - it pays a merchant or biller: the parser's top-up flag, a merchant-QR payee, or a
    payment header (`PAYMENT COMPLETED`, a bill payment).
  A plain person-to-person transfer that matches none of these teaches nothing. A friend's
  "Transfer Completed" slip in the person's gallery must not teach the friend's account as
  the person's own, even when the person is the receiver.
- A slip marked incoming teaches `(wallet, receiver_acct_last4)` instead, so the sender's
  account on someone else's payment is never learned as the person's own. The parser has no
  direction flag of its own, so the import marks a slip incoming only when all three hold: the
  bank's wording says money arrived ("เงินเข้า", "you received", "deposit received", …), the
  receiver is one of the person's `owner_names`, and there is no BOT QR. A BOT QR's bank code
  names the **sender's** bank, so a QR slip would teach the wrong wallet; without one, the
  printed bank is the receiving app. An arrival with a QR, or one with no receiver digits,
  teaches nothing at all rather than guessing a side.
- Each sighting adds one to `seen_count` on a live import. A re-parse counts every stored slip
  once and takes the larger of that count and the stored one, so running the re-parse after
  every import never inflates the count. It learns account numbers in the order the slips were
  seen (record date, then created time), so the account seen first becomes the wallet's main
  slot whatever its digits are. A slip the person saved and marked income does not teach its
  sender: someone else paid it.
- Learning is a hint, not part of the import: a failed pocket creation, record move or
  backfill is logged and the slip still imports with the digits it showed.
- Saving a transfer by hand with a destination wallet and a stored receiver `last4` teaches
  that `(wallet, last4)` with the chosen pocket, but only when the save changes the
  destination (`to_account_id` or `to_pocket_id`). Editing a note or an amount teaches
  nothing. A hand teach sets `taught_by_hand`, does not increment `seen_count`, and removes
  every other row with the same `last4`: the person's explicit choice wins, so no stale
  ambiguity remains. Learning from slips never overwrites a hand-taught row's wallet or
  pocket.

### Pockets per account number

- The first account learned for a wallet stays on the wallet's main slot (`pocket_id NULL`).
  It does not move when later accounts appear.
- A different account for the same wallet gets its own pocket on its **second** sighting, so
  one OCR misread cannot create a pocket. The pocket is named `•••2222`, starts with no
  balance check (the Wallet sheet shows "Set balance"), and is only made while the wallet is
  enabled: a disabled wallet records the digits and creates no pocket. The person can rename
  it.
- Creating that pocket moves the wallet's slip records that belong to the account and sit in
  the main slot: `account_id` is the wallet and `sender_acct_last4` is the account (or the
  record is income with that `receiver_acct_last4`), and a transfer whose destination is that
  wallet and `receiver_acct_last4` names it moves its `to_pocket_id` too. Records the person
  already saved by hand never move: `is_reviewed = 0` is the app's marker for "never edited",
  so a filed record keeps the slot the person chose.
- An imported record from a known account goes straight into its pocket: `pocket_id` comes
  from the learned row. A newly created pocket takes the record being imported with it.

### Recognising a transfer to an own account

At import time, and again on every re-parse:

1. The receiver `last4` matching exactly one learned own slot **other than the source slot**
   is not enough on its own. The digit collision becomes a transfer only with a second
   signal that the slip is the person's own move: the slip is a name self-transfer, the
   receiver name matches `owner_names`, or the matching row was taught by hand. A
   merchant-QR, top-up or bill payment never converts, because spending at a shop whose
   number happens to end in the same four digits is still spending.
2. When the second signal holds, the record gets `to_account_id` and `to_pocket_id` from
   that one row, and a spending slip loses its category.
3. Two or more matches (the same four digits at two wallets) are ambiguous and give no
   destination. A slip the name rule already calls a transfer stays one, and its route shows
   `Outside · •••2222` until the person picks the wallet.
4. An incoming slip is not turned into a transfer by this rule: its wallet is the receiving
   one, not a source.

The name rule (`detect_self_transfer`) still marks a transfer when the digits are unknown, and
its `to_account_id` stays `NULL` until the digits are learned.

### Backfill

When a new `(wallet, last4)` is learned, records imported from slips whose
`receiver_acct_last4` is that number, still `kind = 'transfer'`, `to_account_id IS NULL`,
`is_reviewed = 0` and no holding, get `to_account_id` and its pocket. This is the "transfer
first, own account later" order: the K PLUS slip lands in Outside, then the first MAKE slip
fills its destination in. Only records already stored as transfers and never saved by hand
are touched; a spending record is never converted by the backfill, and a transfer the person
filed with destination outside keeps its `NULL` destination. A record whose source slot is
the destination slot is left alone.

### Showing the digits

- The Wallet sheet and a wallet's row on the Wallet tab show `•••2222` in small secondary text
  under the wallet's Main slot and under each pocket name. A screen reader hears "Account
  ending 2222" instead of the bullets.
- A transfer whose destination has no wallet but whose slip showed a receiver `last4` draws
  `Outside · •••2222` (or `ภายนอก · •••2222`) in its route, so the person can open the record,
  pick the wallet and teach it.

The digits never leave the phone. They are not sent to analytics, sync, intake or donations,
and they are not shown on the Demo's public pages beyond the synthetic Demo data.

### Backup

`export_backup_json` adds `ownBankAccounts` beside `pockets` and `balanceAnchors`. There is
no backup-restore command in this tree (Settings only exports), so no restore code reads it
yet; when one lands it reads the key when it is present, and a backup without it is valid and
restores no own accounts. The `"app": "MooJot"` marker does not change.

## Edge cases

- **The same digits on two cards from one bank**: `(wallet, last4)` has one row, so the two
  cards share a pocket. The app cannot tell them apart by four digits; the person can rename
  the pocket.
- **An account removed or renamed**: the learned row stays, so a later slip still lands in the
  same pocket. The row is not deleted when a pocket is archived.
- **A merchant account that happens to match an own account**: the digits do not win. A
  merchant-QR, top-up or bill payment keeps its spending kind and category. A slip the name
  rule already calls a transfer can still show `Outside · •••2222` in its route, and a hand
  edit moves it and teaches the wallet.
- **A friend's transfer**: a person-to-person slip whose sender is not in `owner_names` and
  is not a name self-transfer teaches nothing, even when the person is the receiver. The
  sender's account is a stranger's, not the person's own.
- **A hand-taught number**: the person's choice wins for good. A note or amount edit never
  re-teaches, every other wallet row with the same digits is gone, and a later slip never
  moves the row to another wallet or pocket.
- **A disabled wallet**: the digits are recorded, but no pocket is made and the wallet is not
  enabled. A later sighting after the person enables the wallet creates the pocket.
- **A three-digit mask**: no `last4`, no learning, no destination. The party order is kept.
- **A reviewed record**: its fields are never rewritten by the re-parse or by the backfill,
  but its stored digits are filled in when missing, so a later hand edit can teach. A reviewed
  income slip teaches nothing, as before.
- **The same slip imported twice**: the duplicate check returns before learning, so the count
  does not grow.

## Considered options

- **Store only on `slips` and join on every read.** Rejected for this version: the transfer
  route and the record sheet read `RecordItem`, and two columns on `records` keep the join out
  of every query while still being written together with the slip in one transaction.
- **Create a pocket on the first sighting.** Rejected: one bad OCR read would create a pocket
  the person has to delete. The second sighting is the smallest evidence that the number is
  real.
- **Move every record, including hand-edited ones, into the new pocket.** Rejected: a person
  who filed a record in Main chose that slot, and the app has no way to explain a silent move.
  `is_reviewed` is the marker, so only untouched slip records move.
- **Guess between two wallets with the same digits.** Rejected: a wrong destination is worse
  than no destination, because it moves the wallet balance. The person can pick.
- **Treat every slip's receiver digits as the person's own.** Rejected: an incoming payment
  from a friend would teach the friend's account as the person's own. The incoming wording and
  the owner name are required, and a BOT QR is excluded because its bank code is the sender's.
