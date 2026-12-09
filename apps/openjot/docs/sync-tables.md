# Sync tables

Which tables sync, and how. The list is the registry in `src-tauri/src/sync/tables.rs`; this page
is its reading. [ADR 0023](adr/0023-sync-state-and-tombstones-live-beside-the-tables.md) decides
the design, and the guard test (`every_table_is_registered_once_and_each_synced_table_has_its_triggers`)
fails when a table in the database is in none of the three lists.

## Synced tables

Each row of a synced table is one record of the type in the second column. The key is the row
id; a composite key is the JSON array of its columns (`["kbank","4321"]`). Device-local columns
never leave the phone and get no clock.

| Table | Record type | Key | Device-local columns |
|---|---|---|---|
| `accounts` | `ledger.account` | `id` | `uses_shared_album` |
| `categories` | `ledger.account` | `id` | |
| `pockets` | `ledger.account` (a child account, parent `account_id`) | `id` | |
| `tags` | `ledger.tag` | `id` | |
| `records` | `ledger.transaction` | `id` | |
| `recurring_rules` | `openjot.recurring-rule` | `id` | |
| `budgets` | `openjot.budget` | `id` | |
| `payee_rules` | `openjot.payee-rule` | `id` | |
| `balance_anchors` | `openjot.balance-check` | `id` | |
| `holdings` | `openjot.holding` | `id` | |
| `holding_checks` | `openjot.holding-check` | `id` | |
| `people` | `openjot.person` | `id` | `contact_key`, `photo_path` |
| `debts` | `openjot.debt` | `id` | `photo_path` |
| `debt_payments` | `openjot.debt-payment` | `id` | |
| `slips` | `openjot.slip` | `id` | `media_store_id`, `image_path` |
| `slip_corrections` | `openjot.slip-correction` | `record_id` | |
| `own_bank_accounts` | `openjot.account-number` | `account_id`, `last4` | |

The mappings for pockets, balance anchors, debts and holdings are decided in ADR 0023; they are
reversible until release 1 ships.

## Child tables

A child row is part of its parent record and syncs as one field of it. Editing a child (adding a
tag, removing a claim) stamps the parent's field, never a clock of its own.

| Child table | Field on the record | What it holds |
|---|---|---|
| `record_tags` | `_tags` | the tag ids of the record |
| `record_claims` | `_claims` | the statement lines or slips the record stands for, with their amounts |
| `record_legs` | `_legs` | the record's legs (created by #1356, OpenJot ADR 0022); the field is the whole list, with no clock of its own |

`record_legs` is not created by ADR 0023. The triggers take it up when the table exists: the next
start regenerates the triggers, and the tombstone of a record then carries `_legs`.

## Device-only tables

These never sync. Each one can be fetched again, rebuilt, or is a secret of this device, or is
sync's own state.

| Table | Why it stays on the device |
|---|---|
| `app_settings` | It holds the OCR API key and per-device switches. In release 1 it is device-only; the person's month start, week start and owner names move to a later `openjot.preferences` record (#1408). |
| `activity_log` | A per-day counter for this phone's streaks. |
| `scanned_media` | This phone's gallery scan bookkeeping; scanning again rebuilds it. |
| `scanned_months` | This phone's gallery scan bookkeeping; scanning again rebuilds it. |
| `intake_receipts` | Receipts for the feedback and slip donations this phone sent, with the secret that deletes each one. ADR 0006 lists it as device-only; a backup still carries it to a new phone (intake [ADR 0001](../../intake/docs/adr/0001-intake-holds-masked-donations-and-feedback.md), decision 10). |
| `instrument_prices` | A price cache, fetched again from the platform. |
| `price_feed_files` | A price cache, fetched again from the platform. |
| `sync_clock` | Sync's own state: this device's clock. |
| `sync_rows` | Sync's own state: each synced row's clock and tombstone. |
| `sync_extra_fields` | Sync's own state: the fields the mapper received but OpenJot has no column for (unknown fields, and the shadow of each ledger field), kept with their clocks so they go back out unchanged ([sync-mapper.md](sync-mapper.md)). |
| `sync_held_records` | Sync's own state: whole records the mapper holds instead of writing: an unmapped type, a parent that has not arrived, a duplicate, or a currency other than THB. |
| `sync_review` | Sync's own state: the Needs review flags on the records the mapper wrote or held. |
| `sync_engine` | Sync's own state on this phone, one row: the signed key bundle, the relay's origin, the account id, the last run's time and the space the ledger syncs with (`ledger_space`). Each space's engine state is in `sync_spaces`. It never holds a secret: the account root key and the relay's token live only in the keystore blob ([sync-adapter.md](sync-adapter.md), "What is stored"). |
| `sync_spaces` | One row per space this phone syncs (root ADR 0010): the space id, its kind (`personal`, `household` or `summary`), that space's engine state, and the re-signs it still owes (`resign_json`). `sync_engine.ledger_space` names the one whose records map to OpenJot's tables. It holds no secret either. |
| `sync_field_clocks` | Sync's own state: the clock of each field edited after its row's base. |
| `sync_joins` | One row per join this phone sent and has not accepted (root ADR 0010): the space, invite, genesis, inviter, the name sent and when, and what a run learned about the waiting join (`waiting_json`). It holds no secret. |

## Adding a table

1. Create it in `init_db`, before `sync::store::install` is called.
2. Add it to `tables.rs`: to `SYNCED` (with its record type, key and device-local columns), to
   `CHILDREN` (with its field on the record), or to `DEVICE_ONLY` (with the reason).
3. Run the tests. The guard test fails for a table in none of the three lists, and the migration
   test fails when a synced row has no live sync entry.

The triggers are generated from the table's columns at each start, so a new column is covered as
soon as the table is altered; a test that drops a column calls `drop_triggers` first.

## Rebuilding a table

A migration that rebuilds a synced or child table (create a new table, copy the rows, drop the
old one, rename the new one) drops the sync triggers first, and `store::install` recreates them.
Without that, the record's delete trigger names a table that no longer exists. `drop_triggers`
is `#[cfg(test)]` today; the first such migration makes it `pub(crate)` for production use.

## Seeds and the floor clock

The app writes some rows itself: the banks, the cash wallet, the investment apps, the card
wallets, the default categories and the merchant rules (`seed_defaults` in `db.rs`), and each
recurring posting. They go through `store::seed_row` or get `store::set_floor`, so their base
clock is the floor: the zero clock (millisecond 0, counter 0, a zero device id), the same on every
phone. The same seed on two phones merges to no change, and a person's edit or delete on any phone
beats them. A seed the person deleted is never seeded again. ADR 0023, decision 6, has the reasons.
An install whose seeds carry the per-device floor from before #1503 moves them to the zero clock once,
when the database opens (`store::move_old_floor`).
