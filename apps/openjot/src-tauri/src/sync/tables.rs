//! The registry: one place that decides what syncs (OpenJot ADR 0023). Every table in the database
//! is in exactly one of `SYNCED`, `CHILDREN` or `DEVICE_ONLY`; the guard test in `store` fails
//! otherwise. The triggers `store::install` generates come from this list.

/// A table whose rows sync. Each row is one record of `record_type` (ADR 0006).
pub struct Synced {
    pub table: &'static str,
    pub record_type: &'static str,
    /// The key columns. One column is the row id; several are a JSON array of their values.
    pub key: &'static [&'static str],
    /// Columns that stay on this device and never get a clock (they are re-fetched or device secrets).
    pub device_local: &'static [&'static str],
}

/// A table whose rows are part of a `records` row, and sync as one field of it.
pub struct Child {
    pub table: &'static str,
    /// The field name on the parent record, which starts with `_` so no column can share it.
    pub field: &'static str,
}

/// A table that stays on this device, with the reason.
pub struct DeviceOnly {
    pub table: &'static str,
    pub reason: &'static str,
}

pub const SYNCED: &[Synced] = &[
    Synced {
        table: "accounts",
        record_type: "ledger.account",
        key: &["id"],
        device_local: &["uses_shared_album"],
    },
    Synced {
        table: "categories",
        record_type: "ledger.account",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "pockets",
        record_type: "ledger.account",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "tags",
        record_type: "ledger.tag",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "records",
        record_type: "ledger.transaction",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "recurring_rules",
        record_type: "openjot.recurring-rule",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "budgets",
        record_type: "openjot.budget",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "payee_rules",
        record_type: "openjot.payee-rule",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "balance_anchors",
        record_type: "openjot.balance-check",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "holdings",
        record_type: "openjot.holding",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "holding_checks",
        record_type: "openjot.holding-check",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "people",
        record_type: "openjot.person",
        key: &["id"],
        device_local: &["contact_key", "photo_path"],
    },
    Synced {
        table: "debts",
        record_type: "openjot.debt",
        key: &["id"],
        device_local: &["photo_path"],
    },
    Synced {
        table: "debt_payments",
        record_type: "openjot.debt-payment",
        key: &["id"],
        device_local: &[],
    },
    Synced {
        table: "slips",
        record_type: "openjot.slip",
        key: &["id"],
        device_local: &["media_store_id", "image_path"],
    },
    Synced {
        table: "slip_corrections",
        record_type: "openjot.slip-correction",
        key: &["record_id"],
        device_local: &[],
    },
    Synced {
        table: "own_bank_accounts",
        record_type: "openjot.account-number",
        key: &["account_id", "last4"],
        device_local: &[],
    },
];

pub const CHILDREN: &[Child] = &[
    Child {
        table: "record_tags",
        field: "_tags",
    },
    Child {
        table: "record_claims",
        field: "_claims",
    },
    Child {
        table: "record_legs",
        field: "_legs",
    },
];

pub const DEVICE_ONLY: &[DeviceOnly] = &[
    DeviceOnly {
        table: "app_settings",
        reason: "holds the OCR API key and per-device switches; a later openjot.preferences record carries the person's settings (#1408)",
    },
    DeviceOnly {
        table: "activity_log",
        reason: "a per-day counter for this phone's streaks",
    },
    DeviceOnly {
        table: "scanned_media",
        reason: "this phone's gallery scan bookkeeping; it can be rebuilt by scanning again",
    },
    DeviceOnly {
        table: "scanned_months",
        reason: "this phone's gallery scan bookkeeping; it can be rebuilt by scanning again",
    },
    DeviceOnly {
        table: "intake_receipts",
        reason: "a device secret for sending feedback and donation receipts",
    },
    DeviceOnly {
        table: "instrument_prices",
        reason: "a price cache that is fetched again from the platform",
    },
    DeviceOnly {
        table: "price_feed_files",
        reason: "a price cache that is fetched again from the platform",
    },
    DeviceOnly {
        table: "sync_clock",
        reason: "sync's own state: this device's clock",
    },
    DeviceOnly {
        table: "sync_rows",
        reason: "sync's own state: each row's clock and tombstone",
    },
    DeviceOnly {
        table: "sync_field_clocks",
        reason: "sync's own state: each edited field's clock",
    },
    DeviceOnly {
        table: "sync_extra_fields",
        reason: "sync's own state: the unknown fields and the ledger fields the mapper received, kept with their clocks",
    },
    DeviceOnly {
        table: "sync_held_records",
        reason: "sync's own state: whole records the mapper holds (an unmapped type, a parent not there yet, a duplicate)",
    },
    DeviceOnly {
        table: "sync_review",
        reason: "sync's own state: the Needs review flags of the records the mapper wrote or held",
    },
    DeviceOnly {
        table: "sync_engine",
        reason: "sync's own state: the device's row on this phone (the relay's origin, the signed key bundle, the ledger's space); never a secret",
    },
    DeviceOnly {
        table: "sync_spaces",
        reason: "sync's own state: each space's engine state on this phone; never a secret",
    },
    DeviceOnly {
        table: "sync_joins",
        reason: "sync's own state: each join this phone has sent and not yet accepted, with what a run learned about it; never a secret",
    },
];

/// The row id text for a synced table's key: the one column's value, or a JSON array of the values.
pub fn key_expr(prefix: &str, key: &[&str]) -> String {
    match key {
        [one] => format!("CAST({prefix}.{} AS TEXT)", quote(one)),
        many => {
            let parts: Vec<String> = many
                .iter()
                .map(|c| format!("{prefix}.{}", quote(c)))
                .collect();
            format!("json_array({})", parts.join(", "))
        }
    }
}

/// A SQL identifier, quoted. Column names here are plain words, but quoting keeps them safe.
pub fn quote(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn no_table_is_listed_twice() {
        let mut seen = BTreeSet::new();
        let names = SYNCED
            .iter()
            .map(|s| s.table)
            .chain(CHILDREN.iter().map(|c| c.table))
            .chain(DEVICE_ONLY.iter().map(|d| d.table));
        for name in names {
            assert!(seen.insert(name), "{name} is listed twice");
        }
    }

    #[test]
    fn a_child_field_starts_with_an_underscore_and_is_not_a_column() {
        for child in CHILDREN {
            assert!(child.field.starts_with('_'), "{}", child.field);
        }
    }

    #[test]
    fn a_composite_key_is_a_json_array() {
        assert_eq!(key_expr("NEW", &["id"]), "CAST(NEW.\"id\" AS TEXT)");
        assert_eq!(
            key_expr("NEW", &["account_id", "last4"]),
            "json_array(NEW.\"account_id\", NEW.\"last4\")"
        );
    }
}
