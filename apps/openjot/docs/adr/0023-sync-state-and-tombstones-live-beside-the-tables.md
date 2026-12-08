---
status: accepted
date: 2026-12-08
---

# Sync state and tombstones live beside the tables

## Status

Accepted, 2026-12-08 (owner: "do it all, do not ask me to confirm"; #583).

## Context

Sync ([ADR 0002](../../../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md) and
[ADR 0006](../../../../docs/adr/0006-the-shared-ledger-both-apps-write-accounts-and-transactions.md))
merges two phones' edits field by field. For that, OpenJot's database needs three things it does
not have today: a hybrid logical clock on each field, a tombstone for each deleted row (so a
delete on one phone can win over an edit on another), and ids that two phones can create
without meeting. The app's read queries and its UNIQUE columns (`tags.name`, `payee_rules.pattern`)
must keep working unchanged, and a 1.12.0 database must keep every row and every total.

## Decision

1. **The clock state and the tombstones live in three side tables, written by triggers, not in
   columns on the live tables.** `sync_rows` keeps each synced row's base clock and, once it is
   deleted, its tombstone. `sync_field_clocks` keeps the clock of each field edited after the
   row's base. `sync_clock` keeps the device's clock. The live tables hold only live rows, so
   no read query changes, and the triggers are generated from `src-tauri/src/sync/tables.rs`
   (the registry) and regenerated when a column or a child table is added.
   - Why not `updated_at` and `deleted_at` columns: every read would need to filter the
     deleted rows, a UNIQUE column such as `tags.name` would block a name reused after its
     delete, and a write path or a foreign-key cascade that forgot the column would silently
     skip the sync. The triggers cover every write and every cascade, and a restore puts the
     row back exactly as it was.
   - A delete stays a plain `DELETE`. A `BEFORE DELETE` trigger copies the row, every column
     and each child table, into the tombstone first. A cascade from a deleted record
     tombstones its tags, slips, claims, legs and debts as well; the record's own field
     clocks are left alone.

2. **Clocks are computed in SQL and match `packages/sync-core`.** A clock is 12 hex digits of
   milliseconds, 4 of a counter and 16 of a device id (ADR 0006, decision 5). The pure Rust
   functions in `sync/clock.rs` and the SQL in `tick_sql` are checked against the same shared
   vectors (`packages/sync-core/vectors/merge.json`). There is one tick per row per trigger,
   not per statement.

3. **Ids: UUIDv7 for new rows, UUIDv8 for recurring postings.** A new row id is `Uuid::now_v7()`
   (prefixes such as `tag_` and `cat_custom_` stay). Existing ids are never rewritten. A posting
   of a recurring rule takes its id from the rule and the due date: the first 16 bytes of the
   SHA-256 of `openjot.recurring-posting`, the rule id and the date, made into a UUIDv8. Two
   phones that post the same due rent write the same record. A posting whose record already
   exists is skipped without an error, and its tags are not added again. The app shell makes
   the id of a reconciliation adjustment the same way, with `uuidV7` (`src/lib/uuid.ts`), so
   such ids sort by when they were made.
   - **A debt payment that a record save inserts** (amended 2026-12-08, #1415) takes a UUIDv8 of
     its record and its debt, as a recurring posting does, with the label `openjot.debt-payment`
     (`db::stable_uuid_v8`). A re-save writes only the payments that changed: an unchanged one
     keeps its row and its clocks, a changed amount is updated in place, and a payment written
     before this rule keeps its id. So two phones never write two payments for one record and
     one debt. A new record's payments (`pay_back`, the wallet reconcile) keep UUIDv7 ids,
     because their record id is new.

4. **Legs are one field of the record (`_legs`).** A leg has no clock of its own. Editing a
   record's legs stamps the `_legs` field, and a merge takes the whole list from the newer
   clock. This is the same rule as `_tags` and `_claims`.

5. **The mappings for four kinds of row.** These were chosen by the lead on 2026-12-08 under the
   owner's instruction; they are reversible until release 1 ships.
   - **Pockets** are child `ledger.account` records, with `account_id` as the parent.
   - **Balance anchors** are `openjot.balance-check` records. An anchor the engine keeps
     (ADR 0020 section 5) is the same record with `kept` set.
   - **Debts** are `openjot.person` (the person), `openjot.debt` (the lent, reimbursement or
     borrowed amount), and `openjot.debt-payment` (each payment). They are not receivable legs
     on the transaction, because ADR 0013 and ADR 0015 keep a debt as a note on a spending or
     income record.
   - **Holdings** are `openjot.holding` and `openjot.holding-check`; a buy is a transaction
     (ADR 0017), as before.

6. **Rows the app writes by itself carry the floor clock.** The seeds (the banks, the cash
   wallet, the investment apps, the card wallets, the default categories and the merchant rules)
   and each recurring posting are written by the app, not by a person. Their base clock is the
   floor: millisecond 0, counter 0 and a zero device id, the same on every phone (`FLOOR_CLOCK_SQL`
   in `sync/clock.rs`). So the same seed on two phones has the same clock and merges to no change.
   Every real clock is greater, so a person's edit or delete on any phone wins over a default another
   phone wrote later. Without the floor, the default's tick would be the newer clock. A floor written
   per device before #1503 moves to the zero clock once, when the database opens
   (`store::move_old_floor`). The choice is reversible.
   `store::seed_row` writes a seed: a seed the person deleted is never seeded again
   (its tombstone holds), and a seed that is still exactly as written, with no edit, gets the
   floor. `store::set_floor` gives a posting the floor after its record and tags are written. A
   backfill of a row that existed before sync keeps a real tick, because that row may hold the
   person's edits. A seed value that differs between app versions ties at the zero clock: the greater value wins,
   and the merge flags `same-clock`. `openjot.created_at` and `openjot.updated_at` are different: the greater
   value does not win on the row. The row keeps its own value and nothing is flagged, though the engine's
   merged copy, and so the relay and a phone that does not have the row yet, holds the greater value. Neither is sent at the zero
   clock, except a recurring posting's `created_at`, which is sent so that a phone that does not have the
   posting dates it as the poster did (`sync-mapper.md`, "Clocks on write").

## Consequences

- **Tombstones are never purged.** ADR 0006 keeps a deleted record, with its fields, so other
  devices learn of the delete and it can be restored, so `sync_rows` grows with every delete. The size is one row per
  delete, and it is not read by any screen.
- **A save writes only the tags that changed.** The tag writer deletes the tags that left and
  inserts the new ones with `INSERT OR IGNORE`; an ignored insert fires no trigger, so a save
  that keeps its tags leaves `_tags` alone.
- **A child table stamps its field whenever a row of it is written.** So a save must not rewrite
  rows that did not change: the tag writer touches only the tags that changed, and the legs
  writer (#1412) writes nothing when a record's legs are unchanged and replaces them only on a
  real change, which moves `_legs` once.
- **A cloned install shares a device id.** A restored disk image has the same `sync_clock` row
  as the original, so two devices can write the same clock. Two devices with the same id cannot
  break a tie, so a clone must get a new device id before it syncs. `unlock_keys` does that: when the keys
  do not open or do not match the saved state, `drop_restored` drops the state and renews the device id in
  one transaction (`RENEW_DEVICE_SQL`).
- **Seeded wallets and categories share fixed ids across phones.** The banks, the cash wallet,
  the investment apps and the default categories have the same ids on every install, so they
  merge rather than duplicate.
- **A recurring posting deleted on this phone is not posted again here.** Its id is fixed by the
  rule and the date, and a posting counts as present when its live record exists or its
  tombstone does, so this phone skips that date and advances the rule. Another phone's post of
  the same date carries the floor clock (decision 6), so the delete wins over it.
- **A key change is a rename.** An update that changes a row's key moves its clock state to the
  new key and leaves no tombstone for the old one.
- **`restore_row` skips a child whose target is gone.** A tag deleted since the record was
  deleted is not restored onto it; the record and its other children come back.
- **Tests that drop columns call `drop_triggers` first.** SQLite refuses to drop a column that a
  trigger names. The migration tests that simulate an old database do this.
- **Device-local columns keep no clock.** The `device_local` list in `tables.rs` (for example a
  photo's path on this phone) is excluded from the clock writes and from the trigger's `WHEN`,
  so an edit to only those columns does not tick. They are still kept in a tombstone, so a
  restore returns them.
