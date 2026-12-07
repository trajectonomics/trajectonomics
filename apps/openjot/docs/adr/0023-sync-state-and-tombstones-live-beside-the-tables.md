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
   vectors (`packages/sync-core/vectors/merge.json`). Every trigger ticks once, and every clock
   it writes in that statement is the same tick.

3. **Ids: UUIDv7 for new rows, UUIDv8 for recurring postings.** A new row id is `Uuid::now_v7()`
   (prefixes such as `tag_` and `cat_custom_` stay). Existing ids are never rewritten. A posting
   of a recurring rule takes its id from the rule and the due date: the first 16 bytes of the
   SHA-256 of `openjot.recurring-posting`, the rule id and the date, made into a UUIDv8. Two
   phones that post the same due rent write the same record. A posting whose record already
   exists is skipped without an error, and its tags are not added again.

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

## Consequences

- **Tombstones are never purged.** ADR 0006 keeps a deleted record, with its fields, so other
  devices learn of the delete and it can be restored, so `sync_rows` grows with every delete. The size is one row per
  delete, and it is not read by any screen.
- **Re-saving a record's tags or legs stamps the field even when nothing changed.** The child
  rows are deleted and inserted again, and each insert stamps `_tags` or `_legs`. A merge then
  takes the newer list, which is the same list, so no value changes.
- **A cloned install shares a device id.** A restored disk image has the same `sync_clock` row
  as the original, so two devices can write the same clock. The clock's device id is the
  tie-breaker; a clone should be given a new one before it syncs.
- **Seeded wallets and categories share fixed ids across phones.** The banks, the cash wallet,
  the investment apps and the default categories have the same ids on every install, so they
  merge rather than duplicate.
- **A recurring posting deleted on one phone can come back.** Its id is fixed by the rule and
  the date. A posting checks only for a live record with that id, so when another phone posts
  the same date, it writes the record again under the same id, and that insert is newer than
  the tombstone, so it wins.
- **Tests that drop columns call `drop_triggers` first.** SQLite refuses to drop a column that a
  trigger names. The migration tests that simulate an old database do this.
- **Device-local columns keep no clock.** The `device_local` list in `tables.rs` (for example a
  photo's path on this phone) is excluded from the clock writes and from the trigger's `WHEN`,
  so an edit to only those columns does not tick. They are still kept in a tombstone, so a
  restore returns them.
