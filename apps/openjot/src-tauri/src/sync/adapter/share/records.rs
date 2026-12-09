use std::collections::BTreeMap;
use std::sync::Mutex;

use rusqlite::Connection;
use serde_json::{Value, json};

use super::*;
use crate::sync::adapter::store;
use crate::sync::adapter::{OsRandom, Session};
use crate::sync::core::clock::tick;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::{Env, Input, Output, RecordWire, step};

/// Feeds `wires` to one space's engine as one `local-records` batch, then saves that space's state. The device clock
/// of the space moves past every clock the batch carries (the engine's own rule), so the next tick is newer still.
fn feed_wires(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    wires: Vec<RecordWire>,
    at_ms: u64,
) -> Result<(), &'static str> {
    let (outputs, saved) = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: at_ms,
            random: &mut random,
        };
        let outputs = step(
            &mut space.state,
            &mut space.keyring,
            Input::LocalRecords { records: wires },
            &mut env,
        );
        let saved = serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?;
        (outputs, saved)
    };
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    if outputs
        .iter()
        .any(|output| matches!(output, Output::LocalRefused { .. } | Output::Problem { .. }))
    {
        return Err(BAD_RECORD);
    }
    Ok(())
}

/// Writes share records into a space (ADR 0010, decision 6): each field of each record carries a fresh tick of that
/// space's device clock, the batch goes to the space's engine as one `local-records`, and the state is saved. The
/// next run pushes them. A record the engine refuses is `bad-record`; the records before it stay written.
pub fn write_share_records(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    records: &[ShareRecord],
    at_ms: u64,
) -> Result<(), &'static str> {
    let synced = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    let mut clock = synced.state.clock.clone();
    let mut wires = Vec::with_capacity(records.len());
    for record in records {
        let mut fields: BTreeMap<String, (Value, String)> = BTreeMap::new();
        for (name, value) in &record.values {
            clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
            fields.insert(name.clone(), (to_serde(value), clock.clone()));
        }
        // If this record is currently tombstoned (`deleted: true`), clear `deleted` with a fresh
        // clock so the merge revives it instead of keeping the old tombstone (e.g. summaries off -> on).
        let was_deleted = synced
            .state
            .record(&record.record_type, &record.id)
            .is_some_and(|existing| {
                matches!(
                    existing.fields.get("deleted"),
                    Some((crate::sync::core::jcs::JsonValue::Bool(true), _))
                )
            });
        if was_deleted && !fields.contains_key("deleted") {
            clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
            fields.insert("deleted".to_string(), (Value::Bool(false), clock.clone()));
        }
        wires.push(RecordWire {
            record_type: record.record_type.clone(),
            id: record.id.clone(),
            fields,
        });
    }
    feed_wires(db, session, space_id, wires, at_ms)
}

/// Deletes a share record from a space: a tombstone through the same path as a write (the mapper's form: every field
/// the record holds, at a fresh tick each, and `deleted: true` at a fresh tick). A record this phone does not hold
/// still gets its tombstone, so the delete reaches a phone that does.
pub fn delete_share_record(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    record_type: &str,
    id: &str,
    at_ms: u64,
) -> Result<(), &'static str> {
    let (existing, mut clock) = {
        let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
        (
            space.state.record(record_type, id).cloned(),
            space.state.clock.clone(),
        )
    };
    let mut fields: BTreeMap<String, (Value, String)> = BTreeMap::new();
    if let Some(record) = &existing {
        for (name, (value, _)) in &record.fields {
            if name == "deleted" {
                continue;
            }
            clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
            fields.insert(name.clone(), (to_serde(value), clock.clone()));
        }
    }
    clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
    fields.insert("deleted".to_string(), (json!(true), clock));
    feed_wires(
        db,
        session,
        space_id,
        vec![RecordWire {
            record_type: record_type.to_string(),
            id: id.to_string(),
            fields,
        }],
        at_ms,
    )
}
