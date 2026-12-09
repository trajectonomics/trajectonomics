# The sync mapper

The mapper turns OpenJot's rows into sync records and merged records back into rows (OpenJot ADR
0024, root ADR 0006). It lives in `src-tauri/src/sync/mapper/`. The engine merges and validates;
the mapper never re-implements either. The tables and their record types are the registry in
`sync/tables.rs` ([sync-tables.md](sync-tables.md)). Where this page and the schema in `db.rs`,
`legs.rs` or `debts.rs` disagree on a column, the schema wins.

## The one rule

**A column that a ledger field carries is never also sent as `openjot.<column>`.** The ledger field
owns its source columns:

- **Read:** the field's clock is the largest clock among its source columns.
- **Apply:** every source column is rebuilt from the merged field and gets the field's clock.

Sending both would break the merge. Suppose phone A edits the amount and phone B the wallet. The
`legs` field from B carries the old amount at the newer clock, and the two forms would disagree.
ADR 0006 decision 5 also forbids mixing legs from two versions.

**Shadows.** Apply stores each received ledger field `[value, clock]` verbatim in
`sync_extra_fields`. On read, a shadow whose clock is at least the derived field's clock is sent
instead of the derived value. That keeps leg keys, order and anything else OpenJot can't express,
byte for byte, so an older OpenJot never erases what a newer app wrote.

## Tables to records

`id` is the record id and never a field. Every record has `deleted`. For each table, the
`openjot.<column>` fields are its columns (from `PRAGMA table_info`) minus the key, the
device-local columns (`tables.rs`) and the ledger-owned columns. Each carries the raw SQLite value:
null, integer (satang stays an integer, 0/1 flags stay integers) or text.

### `ledger.account`

| Table | Ledger fields (source columns) | `openjot.*` | Never sent |
|---|---|---|---|
| `accounts` | `name` ← name_en; `names` ← {en: name_en, th: name_th}; `kind`, `type` ← kind; `display` ← {color}; `currency` | bank_code, enabled | uses_shared_album |
| `categories` | `name`, `names`; `type` ← kind (spending → `expense`, income → `income`); `kind: "salary"` for `cat_salary` only; `display` ← {color, icon}; `archived`; `currency` | is_system, sort_order | |
| `pockets` | `name`; `parent` ← account_id; `type` ← the parent's type; `display` ← {color, icon}; `archived`; `currency` | sort_order, created_at | |

- **`kind`:** `accounts.kind` ⇄ ledger `kind`: bank ↔ `bank`, wallet ↔ `ewallet`, cash ↔ `cash`,
  invest ↔ `investment`, card ↔ `card`. `type` is `liability` for a card and `asset` otherwise.
- **Clocks:** `type` and `kind` take the kind column's clock (a pocket's `type` takes account_id's).
  `name` and `names` both read at the larger of name_en's and name_th's clocks. On apply, if `name`
  is newer than `names`, both Languages are set to `name`. `display` takes the larger of color's
  and icon's. `currency` is always `"THB"` at the zero clock (32 `0`s).
- **Which table a pulled account goes to:**
  - an existing row or tombstone with that id wins;
  - else a `parent` that is an `accounts` row means `pockets`;
  - else `income` or `expense` means `categories`;
  - else `asset` or `liability` means `accounts`.

### `ledger.tag`

`name`, `display` ← {color}, `openjot.disabled`, `openjot.sort_order`.

### `ledger.transaction` (`records`)

| Field | Source |
|---|---|
| `date`, `time`, `memo`, `payee` | local_date, local_time, note, payee_raw (null clears) |
| `legs` | kind, amount_satang, currency, account_id, pocket_id, to_account_id, to_pocket_id, category_id, and the `_legs` child field |
| `tags` | the `_tags` child field: tag ids, sorted |
| `openjot.claims` | the `_claims` child field, as `[{key, amount}]` sorted by key, amount an integer |
| `openjot.*` | every other column, such as payee_normalized, source, parse_status, is_reviewed, category_confirmed, recurring_rule_id, created_at, updated_at, adjusts_since, counts_as_income, sender_acct_last4, receiver_acct_last4, to_holding_id, units, out_of_budget |

`shape` and `external_ref` are not written in release 1. If they are received, they are kept as
unknown fields.

### App-owned types

Every column that isn't the key and isn't device-local is `openjot.<column>`:

- `recurring_rules` → `openjot.recurring-rule`; `tag_ids` stays a JSON string
- `budgets` → `openjot.budget`
- `payee_rules` → `openjot.payee-rule`
- `balance_anchors` → `openjot.balance-check`
- `holdings` → `openjot.holding`
- `holding_checks` → `openjot.holding-check`
- `people` → `openjot.person`, without contact_key and photo_path
- `debts` → `openjot.debt`, without photo_path
- `debt_payments` → `openjot.debt-payment`
- `slips` → `openjot.slip`, without media_store_id and image_path
- `slip_corrections` → `openjot.slip-correction`, with id = record_id
- `own_bank_accounts` → `openjot.account-number`, with id = the `json_array` text `["kbank","4321"]`, split back on apply

## Legs

A leg is `{account, amount, currency}` plus hint keys, which the shared validator ignores. Legs are
written in `legs.rs`'s `ledger_legs` order (ADR 0022 decision 3).

| Leg | `account` | `openjot.role` | More hints |
|---|---|---|---|
| Wallet side | pocket_id, else account_id, else `openjot-no-wallet` | `wallet` | `openjot.kind`; `openjot.wallet` (the parent, on a pocket leg); `openjot.category` (a transfer that has one) |
| Transfer target | to_pocket_id, else to_account_id, else `openjot-no-wallet` | `to` | `openjot.wallet` |
| Main category | category_id, else `openjot-no-spending-category` or `openjot-no-income-category` | `main` | |
| A `record_legs` part | its category_id | `part` | |
| A `record_legs` deduction | `openjot-deduction-<kind>` | the deduction kind | `openjot.label` |

**Signs** (debit positive; amounts are decimal strings with the currency's minor digits, from
`core::currencies`, so THB 12000 satang is `"120.00"`):

| kind | Wallet leg | Other leg |
|---|---|---|
| spending | −amount | main = −(wallet + Σ parts) |
| income | +amount | main = −(wallet + Σ parts) |
| transfer | −amount | `to` = +amount |

- **Cards:** no special case. A card purchase credits the liability (negative), and a payment into
  the card debits it.
- **Holding buys:** a buy is a transfer to the holding's wallet, with `to_holding_id` and `units`
  beside it. Two legs on one account is valid, with shape `split`.
- **Zero amounts:** emitted as they are, so validation flags `zero-leg`.
- **Out of range:** an amount over 2^53 − 1 minor units is not pushed. `list_records` skips the row
  with `unpushable-amount` (see [Listing](#listing)).

**Virtual accounts.** The seven `openjot-no-*` and `openjot-deduction-*` ids are emitted as
`ledger.account` records but are never rows. Every one of their fields has the zero clock, so every
phone emits the same bytes:

| Account | `type` |
|---|---|
| no-wallet | `asset` |
| no-spending-category | `expense` |
| no-income-category | `income` |
| deductions | `expense` (reversible) |

**Decoding `legs` on apply (release 1):**
1. Read the roles from the hints, and decode OpenJot's own spending, income, transfer, salary and
   split legs from them.
2. If there are no hints, decode two legs by account type. A wallet and a category is spending or
   income, by the wallet's sign. Two wallets is a transfer, with the negative side as the source.
3. A leg on a pocket gives pocket_id and its parent as account_id. Trust `openjot.wallet` only when
   the pocket row is absent.
4. Anything else is held, not written, and retried on every start, so an upgrade picks it up:
   hint-less legs of three or more, mixed currencies, two categories, a currency other than THB, or
   an equity leg.

## Listing

`list_records` gives `Listed { records, skipped }`. It writes nothing, so the adapter flags each skipped
row.

- **Records:** each live row and tombstone, the seven virtual accounts, and each held record. A held
  record whose id has a local row (a live row or a tombstone) is sent merged with it, field by field,
  as core `merge_records` merges, so the hold's newer fields and the row's newer edits both reach the
  list. `read_record` gives the same state for one record. A tombstone is never skipped: a tombstone whose
  legs cannot be read lists only the fields it can hold, its `openjot.*` fields and `deleted`
  (`tombstone_fields`).
- **Skipped:** a row whose legs cannot be written. Its `reason` is a fixed code: `unpushable-amount`
  (a magnitude over 2^53 − 1), `unpushable-currency` (no digit count), `unpushable-kind` (a kind that
  is not spending, income or transfer), `unpushable-part` (a part with no category, or of an unknown
  kind), or `unpushable-transfer` (a transfer with parts).

## Clocks on write

- **A row the mapper writes** gets `base_hlc` = the zero clock, plus one `sync_field_clocks` row per
  supplied column at that field's clock.
- **A column nobody supplied** keeps a deterministic default at the zero clock. A zero-clock
  `openjot.` value is sent only when it differs from its default (`is_column_default`): the column's SQL
  default, or an empty `openjot.claims` list. A zero-clock value that differs from the default, such as a
  seed's own value, is sent. The rule holds whether the value came from the row or from a shadow.
- **`openjot.created_at` and `openjot.updated_at` are not sent at the zero clock, with one exception.** Each
  phone stamps its own. A zero-clock clash on either field is not a `same-clock` flag, even when the other
  record comes from an older client. A phone that has the row keeps its own value (the merge keeps it,
  whichever value is greater), and it is never a shadow.
- **The exception is a recurring posting's `openjot.created_at`, which is sent.** A recurring posting is a
  record whose `openjot.source` is `recurring` (the `records.source` that `post_due_recurring` writes). Its
  `created_at` is the start of its due day in the poster's local offset (`local_day_start`), not the time it
  was posted (ADR 0009). `wallet::counts_from` orders a record dated the same day as a balance check by
  `created_at`, and a check made that day already has the rent in it. Without the poster's value, a phone that
  receives the posting dates it when it arrives, counts it after the check and takes the money off the wallet
  again. Two phones in one time zone that post the same rule stamp the same value, so neither row changes and
  nothing is flagged. Its `updated_at` is still not sent.
- **A new row's timestamps.** `created_at` is the text value the record holds at a real clock. At the zero
  clock, which only a recurring posting sends, the text is used only when it is an RFC 3339 timestamp at most
  one day (86,400,000 ms) after the apply's `now_ms` (`is_usable_created_at`). A value that does not parse, or
  that is further ahead, is not believed. Otherwise the timestamp is the record's lowest non-zero clock, or the
  apply's `now_ms` when every clock is the zero clock, never 1970. `updated_at` is the record's value only at a
  non-zero clock; otherwise it is derived the same way. An existing row keeps its own `created_at` and
  `updated_at` unless the record sends a non-zero clock for them.
- **This also stops re-flooring.** `store::seed_row` can't re-floor a merged row, because its base no
  longer carries the zero clock.
- **Pending pushes come from versions, not clocks.** A record with no pushed version is pending. That
  covers seeds and recurring postings, which carry the zero clock: every phone's zero clock is the same,
  so the same seed on two phones merges to no change and they converge without a flag.

## Three new device-only tables

Each is created in `init_db` before `store::install` and registered in `tables.rs` `DEVICE_ONLY`.

- `sync_extra_fields(record_type, record_id, field, value, hlc)` holds unknown fields and shadows.
- `sync_held_records(record_type, record_id, state, reason, waiting_on)` holds whole records that
  aren't in rows: an unmapped type, a parent not there yet, or a duplicate.
- `sync_review(record_type, record_id, reason)` holds the "Needs review" flags.

When an upgrade adds a column that matches a stored `openjot.<column>`, `adopt_extras` moves the
value and clock into the row at start. Each move runs in a savepoint of its own. A value the column
refuses (a CHECK, NOT NULL or type failure), or an extra that is not JSON, is rolled back and stays
an extra, and its record is flagged `adopt-failed` under Needs review. The other values still move.
`adopt_extras` returns `Err` only for a database fault.

## Apply rules

**One `IMMEDIATE` transaction per pulled page,** together with the cursor:
1. Re-read the local record and merge again inside the transaction. Merge is idempotent, and this
   catches an edit made since the engine read the record.
2. Write rows with `INSERT … ON CONFLICT DO UPDATE`, never `OR REPLACE`.
3. Overwrite the row's clocks with the merged ones, so an apply never leaves a local tick on a field
   of a live row.

**Dependency order:** people, accounts, categories, pockets, tags, holdings, rules, records, then the
rest. What still can't be written is held and retried after each page. A transaction that names a
missing tag is written without it, and its `tags` shadow keeps the full list.

**Missing wallet or category:** `records` has no foreign key to them, so hinted transactions are
written at once. Hint-less ones are held with `waiting_on`.

**Deletes:**
- **Deleted on one phone, edited on the other:** the merge is field by field, and `deleted` decides
  visibility. If it is true, delete any live row and write the tombstone JSON from the merged values,
  in the trigger's shape with `_tags`, `_claims` and `_legs`. A deleted record this phone never saw
  goes straight to `sync_rows`.
- **A pulled `deleted: false`:** don't call `restore_row`, which makes its own tick and restores old
  values. Insert from the merged record and overwrite the clocks. `restore_row` is only for a
  person's restore.
- **An unreadable delete:** a pulled delete for a record this phone never had, whose legs cannot be
  read, is written as a tombstone with only the fields above. `apply` treats that tombstone as present,
  so an older live copy of the record, applied later, stays deleted. The tombstone is listed without
  the fields it cannot encode, so it is never skipped as `unpushable-kind`.
- **Cascades:** cascaded row deletes (slips, debts, payments) keep their trigger ticks and are
  pushed. A tag's delete, or a tag clash that moves a tag out, cascades into `record_tags`, and the
  trigger ticks the `_tags` clock of each record that names the tag. That tick is not a change the
  person made on this phone, so the mapper reads each such record's `_tags` clock and its `tags`
  shadow first (`preserve_tags_clocks`), and after the cascade puts the clocks back and rewrites the
  shadow's list without the removed tag, or with the keeper's id (`restore_tags_clocks`). The only
  change is the value. A clash re-points the records to the keeper only after the keeper row is
  written (`reroute_tags`), because `record_tags` references `tags`. A child that arrives live under a
  deleted parent is held as `parent-deleted`. The move of a clashing tag out and the keeper's write run in
  one savepoint (`mapper_clash`): if the keeper's write fails, the move rolls back with it, the loser keeps
  its name, its tag and its `_tags` clocks, and the record is held with `constraint: …`.
  A person deleted while debts still use them is not deleted: they get `deleted: false` at a fresh
  tick.

**`apply` returns `Err` only for a database fault.** Nothing a peer sends makes it fail.

**A local row that cannot be listed is overwritten.** When the local row cannot be encoded as a
record (it is in `Listed.skipped`), `apply` treats it as absent, so a pulled version of it wins
whole and the local values are lost. Such a row was never pushed, so no other phone has them.

**Unmapped and invalid records:**
- **Not canonical:** a value with a float, an integer outside ±(2^53 − 1), or a lone surrogate, or a
  clock out of format. Such a record can be neither held (`sync_held_records` stores canonical JSON)
  nor merged, so it is skipped and its record is flagged `invalid`. The rest of the page still
  applies, and the held copy and the row stay as they were.
- **Unmapped type** (`ledger.entity`, `openretire.*`, anything later): hold it as `unmapped`, never
  show it, and send it back unchanged.
- **Invalid after a merge:** run the core validators (`validate_transaction`, `validate_account`). If
  the rows can hold it, such as an unknown account or a zero leg, write it and add a `sync_review`
  row. If they can't, such as unbalanced legs, a bad type, or a CHECK or NOT NULL failure, hold it
  and flag it. Never drop it. An equal-clock conflict is flagged too.
- **A canonical version clears `invalid`:** a successful write of a record clears its `invalid` flag, and so
  does a canonical version that is already the local row (the unchanged skip). Other Needs review reasons
  stay.

**UNIQUE collisions** (`tags.name`, `payee_rules.pattern`, `slips.content_sha256`,
`slips(sending_bank, trans_ref)`):
- The lower id keeps the row. The other is held as `duplicate`, never deleted.
- Tag references are re-pointed locally, and shadows keep their clocks.
- A losing slip's transaction stays, flagged as a possible double count.

**Keys, placeholders and paybacks:**
- **A key change** is not on the wire. No current path changes a key. Deletes are never inferred
  from missing rows.
- **Card placeholders:** the delete wins. A reviewed placeholder is not revived over the recurring
  posting that replaced it.
- **Payback re-saves** were fixed by #1436.

## Module split

| File | Public functions |
|---|---|
| `mod.rs` | `list_records(conn) -> Listed`, `read_record(conn, type, id) -> Option<RecordState>`, `apply(tx, &[RecordState], now_ms) -> Result<ApplyReport, String>`, `retry_held(tx)`, `adopt_extras(tx) -> Result<usize, String>` |
| `amount.rs` (pure) | `to_decimal(minor, currency)`, `from_decimal(text, currency)` |
| `legs.rs` (pure) | `encode(&TxColumns)`, `decode(&legs, &AccountLookup) -> Decoded \| Held` |
| `account.rs` (pure) | `encode(table, &row)`, `decode(fields) -> (table, columns)`, `virtual_accounts()` |
| `columns.rs` | `row_to_fields`, `fields_to_row`: the generic `openjot.*` codec |
| `side.rs` | reads and writes of extras, shadows, held records and review flags |
| `write.rs` | `upsert_row`, `set_clocks`, `delete_row`, `preserve_tags_clocks`, `restore_tags_clocks`, `reroute_tags` |
