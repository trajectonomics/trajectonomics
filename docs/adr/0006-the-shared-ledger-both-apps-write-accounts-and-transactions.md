# ADR 0006: The shared ledger: both apps write accounts and transactions

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design"). Part of the sync design
that [ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces.

## Context

The owner wants a change made in OpenRetire to show in OpenJot, and the reverse. OpenJot must not
become a double-entry app. OpenJot is responsible for the current year's everyday money, and
OpenRetire for the long-term plan. Apps added later must be able to join.

The two apps store money differently today:

- **OpenJot (Rust, SQLite):** a `records` row is one movement, with `kind`, `amount_satang`, a
  wallet (`account_id`) and a `category_id`. Wallets and categories are separate tables.
- **`traj` (TypeScript, SQLite):** a `tx` holds two or more postings that sum to zero, on
  `account`s typed `asset`, `liability`, `equity`, `income` or `expense` (cli ADR 0017).

One OpenJot record already is a two-posting transaction: "฿120, Food, from KBank" is KBank −120.00
and Food +120.00. Double entry is a storage detail, not something OpenJot has to show.

## Decision

1. **Three families of record types:**

   | Family | Who writes | Examples |
   |---|---|---|
   | **Shared ledger** `ledger.*` | Any app | `ledger.entity`, `ledger.account`, `ledger.transaction`, `ledger.tag` |
   | **App-owned** `<app>.*` | Only that app; others may read | `openjot.budget`, `openjot.payee-rule`, `openjot.recurring-rule`, `openjot.holding`, `openjot.month-summary`; `openretire.scenario`, `openretire.tax-profile`, `openretire.plan-summary` |
   | **Sync's own** `sync.*` | The sync module | `sync.invite`, `sync.device` |

   **What stays on the device:** whatever the device can fetch again or rebuild, and every image.
   For OpenJot that is `scanned_media`, `scanned_months`, `activity_log`, `intake_receipts`,
   `price_feed_files` and `instrument_prices`. Everything the person entered or decided syncs.
   #583 writes OpenJot's exact table list into `apps/openjot/docs/`. #462's "one owner app per
   data kind" now applies only to app-owned types.
2. **`ledger.account`** is both a wallet and a category:
   - `name` (required), `names` (optional, by Language code, for OpenJot's `name_en` and
     `name_th`)
   - `type`: traj's five types
   - `kind` (optional): what OpenJot shows, such as `cash`, `bank`, `ewallet`, `card`,
     `investment`, `receivable`, `payable`, a category kind, or the salary kinds in decision 4
   - `currency`, `parent`, `archived`, `entity`
   - `display`: colour and icon

   OpenJot wallets are `asset` or `liability` accounts, and its categories are `income` or
   `expense` accounts. An account a live transaction uses is archived, never deleted.
3. **`ledger.transaction`:**
   - `date` (local `YYYY-MM-DD`), `time` (optional `HH:MM`), `entity`, `memo`, `payee`, `tags`,
     `external_ref`
   - `legs`: a list of `{account, amount, currency}` with at least two legs. Amounts are decimal
     strings (cli ADR 0009), debit positive. No leg is zero, and the legs sum to zero in each
     currency. A leg's currency equals its account's currency, as `traj` already requires. Currencies are
     ISO 4217 codes with their standard minor digits (THB 2, JPY 0); the table is shared as a
     vector file. An amount's magnitude is at most 2^53 − 1 minor units, which fits both OpenJot's
     `i64` satang and `traj`'s safe integers.
   - `shape`
   - `deleted`

   **Clearing an optional field sets it to `null`**, which is valid. An absent field can't win a
   merge against an older value, so `null` is how a memo, a time or a parent is removed. A
   boolean (`deleted`, `archived`) is always true or false, never `null`.

   OpenJot's `amount_satang` 12000 becomes `"120.00"` at the boundary, and the mapper's vectors
   prove the round trip.
4. **Shapes say how an app may show a transaction.** One pure function, in `packages/sync-core`
   and mirrored in Rust and tested by shared vectors, derives the shape from the legs and their
   accounts' types and kinds. The stored `shape` is only a hint, and a device that computes a
   different one uses its own.

   | Shape | Legs | OpenJot shows | OpenJot edits |
   |---|---|---|---|
   | `simple` | One `asset`/`liability` leg and one `income`/`expense` leg | A record, as today | Yes |
   | `transfer` | Two `asset`/`liability` legs on two different accounts | A transfer, as today | Yes |
   | `salary` | One `income` leg of kind `salary` (gross pay); one `asset` leg (net pay into a wallet); one or more positive deduction legs on accounts of kind `tax-withheld`, `social-security`, `provident-fund` or `other-deduction`; a negative deduction makes it `split` | A record of the net pay with a "Salary" badge | Yes, in the **Salary form** under Income: gross pay, each deduction, and the net pay it works out |
   | `split` | Any other valid transaction | One row with its net effect on the wallet and a "Split · N parts" badge | Read-only by default. **Settings → Advanced → "Edit split transactions"** shows a legs editor |

   How OpenRetire's tax estimate treats each salary deduction is decided in OpenRetire's tax
   ADRs, not here, because the meaning of tax is the owner's call (GOALS).
5. **Two edits merge field by field.**
   - **Each field carries a hybrid logical clock:** 12 hex digits of milliseconds, 4 of a
     counter, then 16 of a random per-install device id. Two clocks compare as strings, so every
     device picks the same winner. The clock reading is an argument to the pure core.
   - **A clock from the future is quarantined.** A device sets aside any change that carries a
     clock more than 24 hours ahead of its own time. Without this rule, one phone set to 2099 (or a
     malicious writer) could stamp a field with a clock nobody could ever beat, and the field could
     never be edited again.
     - The change is released automatically on a later pull, once the device's own clock is
       within 24 hours of it. There is no manual "accept", because accepting is the attack.
     - Meanwhile the record is listed under "Needs review" as "clock ahead". Editing it there
       pushes a normal change, which replaces the quarantined one at the relay, because the relay
       keeps only the latest version.
     - Only clocks a device accepted move its own clock forward.
   - **A local edit always ticks the clock first**, so its clock beats the field's current one.
     Code that sets a field with a clock that doesn't beat it is a bug and is refused.
   - **Merging keeps the newer clock in each field.** If the phone changes the amount while the
     laptop changes the memo, both edits survive. Two different values with the *same* clock
     happen only through a cloned install or a hostile writer. The value whose canonical JSON is
     greater by UTF-8 byte order wins (the order Rust's `str` uses, not JavaScript's UTF-16 `<`), so every device still agrees and merging stays associative, and the record is
     flagged under "Needs review".
   - **Every field is checked before it merges:** a two-item `[value, clock]` with a valid clock.
     Field names are kept as plain data, so a field called `__proto__` is just an unknown field.
   - **`legs` is one field**, so a merge can never mix legs from two versions and break the
     balance.
   - **`deleted` is a field like any other**, so a later edit to another field doesn't bring a
     record back. Restoring a record sets `deleted` to false.
   - **Fields an app doesn't know are kept and sent back unchanged**, including app extension
     fields named `<app>.<field>` (for example `openjot.source`, `openjot.slip_id`). An older
     OpenJot therefore never erases what a newer OpenRetire added.
6. **A record that is invalid after a merge is kept and flagged, never dropped.** An example is a
   transaction whose account was deleted on another device at the same moment. Both apps list
   such records under "Needs review", and the person fixes them. Each one's legs still balance,
   so it counts in balances as stored, and a missing account shows as "(deleted account)". Totals
   therefore don't jump when a record is flagged.
7. **Joining a space that already has data.**
   - **The first device seeds the space.** It uploads its records, then writes a `sync.seed`
     record marked complete.
   - **Another device waits for that marker.** Only then does it match its own accounts to the
     space's accounts, by type, normalised name and currency, so a seed that is still uploading
     can't make it duplicate everything.
   - **The person confirms the matches.** Matched local ids are rewritten to the space's ids, and
     the rest are uploaded as new. Transactions are matched only by `external_ref`.
   - **Duplicates that slip through can be merged later.** "Merge accounts" moves every leg from
     account B to account A and sets B's `merged_into` to A. A device that meets a leg on B shows
     it on A, and rewrites it on the leg's next edit.
8. **Each type has a contract version.** The `v` in the plaintext (ADR 0003) is per type. Adding a
   field keeps the version. Changing a field's meaning bumps it, and readers accept both versions
   during the change. A later app joins by naming its own `<app>.*` types, reading and writing
   `ledger.*` under these rules, and adding its vectors.

## Consequences

- **This conflicts with the correction rule in cli ADR 0017, and the conflict is deliberate.**
  Today `traj` corrects a transaction by voiding it and adding a new one. When two apps edit one
  transaction, it needs a stable id: an edit from OpenJot arrives as a new version of the same
  `tx`. `openretire sync` (#955) needs a cli ADR that:
  - lets a synced transaction be updated in place (its `version` already counts versions);
  - gives `tx` a `deleted` tombstone, which cli ADR 0016 doesn't have today;
  - says how OpenRetire's own corrections reach OpenJot as one record, not a void and a new
    entry.
- OpenJot needs a place for transactions with more than two legs. #583 adds a `record_legs`
  table beside `records`: the record keeps its wallet leg and main category, and the table holds
  the rest.
- **Double counting is the main product risk.** A person may jot a coffee in OpenJot and also
  import the bank statement in OpenRetire. `openretire import` should offer "already recorded"
  matches (same wallet, same amount, a date within a day) before adding a transaction. That
  belongs to #955's follow-up and the `openretire-import` skill.
- The Salary form and the Advanced legs editor are OpenJot features with their own issue, built in
  release 2. Release 1 syncs only between OpenJot devices, so it needs only the `simple` and
  `transfer` shapes and keeps whatever legs it receives.
- How OpenJot's pockets, balance anchors, debts and holdings map (child accounts, app-owned types
  or shared types) is decided in #583 against this ADR, before its migration.
- Tombstones are never purged, and a deleted record keeps its fields so it can be restored. The
  relay can't read them. Erasing a deleted record's fields for good is a later privacy feature.
