//! The stdio harness's library side (OpenJot ADR 0024, decision 9; root ADR 0008, decision 2). The binary
//! `sync-step` is a thin wrapper that reads stdin and writes stdout, so the tests drive these same functions
//! in-process. Every request is one JSON object on one line, and its reply is one line.
//!
//! A one-shot request is `{state, keyring, input, env: {nowMs, random}}`. `state` is the state's JSON form,
//! `input` is an [`Input`], and `random` is the hex of a fixed random stream (empty when the step draws none).
//! The reply is `{state, keyring, outputs}`. `keyring` carries the device's secrets, so the harness is a test
//! tool, never a path the app ships.
//!
//! A session (`sync-step --lines`) keeps devices between requests, each under a handle, so a simulator does not
//! send the state back for every step:
//! - `{start}` replies `{state, keyring}` for the device a scenario's start describes. The start may also carry
//!   the account's `signer` (`{accountId, ed25519Seed}`), the device's `deviceId` and the storage `generation`.
//! - `{load, state, keyring}` keeps that device under the handle `load`, replacing any device already there.
//! - `{handle, input, env}` runs a step on the device under the handle and replies `{outputs}`. It adds `state`
//!   only when the step changed the state, and `keyring` only when it changed the keyring.
//! - `{drop}` forgets the device under the handle. Dropping a handle that is not loaded is also fine.
//!
//! A malformed request, and a step on a handle that is not loaded, gets `{error}`, and the session goes on.

use std::collections::HashMap;
use std::io::{BufRead, Write};

use serde::Serialize;
use serde_json::{Map, Value, json};

use super::state::{BundleState, EngineState, RecordWire, StateParts};
use super::{Env, Input, Keyring, Output, step};
use crate::sync::core::bytes::{FixedRandom, from_hex, to_hex};
use crate::sync::core::ed25519::{ed25519_public_key, x25519_public_key};
use crate::sync::core::record_plaintext::from_serde;

/// The largest time a JavaScript number holds exactly, 2^53 − 1 milliseconds.
const MAX_SAFE_MS: u64 = (1 << 53) - 1;

/// Runs one request that is not a session operation: a `start`, which replies `{state, keyring}`, or a one-shot
/// step, which replies `{state, keyring, outputs}`. A malformed request is an `Err` that names the part that is
/// wrong. A hostile relay message in `input` is not an error: it gets verdicts.
pub fn run_step_json(input: &str) -> Result<String, String> {
    let object = request_object(input)?;
    if object.contains_key("start") {
        return start_reply(&object);
    }
    one_shot_reply(&object)
}

/// The devices a session holds, each under its handle. [`Session::answer`] replies to each request line, and never
/// panics: a malformed request gets an `{error}` reply, and nothing the session holds changes.
#[derive(Default)]
pub struct Session {
    devices: HashMap<String, (EngineState, Keyring)>,
}

impl Session {
    /// Answers one request line with one reply line, which is JSON with no line break in it.
    pub fn answer(&mut self, line: &str) -> String {
        match self.respond(line) {
            Ok(reply) => reply,
            Err(message) => json!({ "error": message }).to_string(),
        }
    }

    fn respond(&mut self, line: &str) -> Result<String, String> {
        if line.trim().is_empty() {
            return Err("the line is empty".to_string());
        }
        let object = request_object(line)?;
        if object.contains_key("start") {
            start_reply(&object)
        } else if object.contains_key("load") {
            self.load(&object)
        } else if object.contains_key("handle") {
            self.handle(&object)
        } else if object.contains_key("drop") {
            self.drop_device(&object)
        } else {
            one_shot_reply(&object)
        }
    }

    /// `{load, state, keyring}`: keeps the device under the handle, replacing any device already there.
    fn load(&mut self, object: &Map<String, Value>) -> Result<String, String> {
        only_fields(object, "load", &["load", "state", "keyring"])?;
        let handle = handle_of(object, "load")?;
        let state = state_of(field(object, "state")?)?;
        let keys = Keyring::from_json(field(object, "keyring")?)?;
        self.devices.insert(handle, (state, keys));
        Ok(json!({ "ok": true }).to_string())
    }

    /// `{handle, input, env}`: runs one step on the device under the handle. The reply has `state` only when the
    /// step changed the state, and `keyring` only when it changed the keyring. A request that does not parse runs
    /// no step, so it changes nothing.
    fn handle(&mut self, object: &Map<String, Value>) -> Result<String, String> {
        only_fields(object, "handle", &["handle", "input", "env"])?;
        let handle = handle_of(object, "handle")?;
        let (state, keys) = self
            .devices
            .get_mut(&handle)
            .ok_or_else(|| format!("no device is loaded under the handle `{handle}`"))?;
        let state_before = state.clone();
        let keys_before = keys.to_json();
        let outputs = step_with(state, keys, field(object, "input")?, field(object, "env")?)?;
        let mut reply = Map::new();
        reply.insert("outputs".to_string(), value_of(&outputs)?);
        if *state != state_before {
            reply.insert("state".to_string(), value_of(&*state)?);
        }
        if keys.to_json() != keys_before {
            reply.insert("keyring".to_string(), keys.to_json());
        }
        line_of(&Value::Object(reply))
    }

    /// `{drop}`: forgets the device under the handle. Dropping a handle that is not loaded is also fine.
    fn drop_device(&mut self, object: &Map<String, Value>) -> Result<String, String> {
        only_fields(object, "drop", &["drop"])?;
        self.devices.remove(&handle_of(object, "drop")?);
        Ok(json!({ "ok": true }).to_string())
    }
}

/// The reply to a `start`: the state and keyring its start describes. A `start` takes no other field.
fn start_reply(object: &Map<String, Value>) -> Result<String, String> {
    only_fields(object, "start", &["start"])?;
    let (state, keys) = start_of(field(object, "start")?)?;
    line_of(&json!({ "state": value_of(&state)?, "keyring": keys.to_json() }))
}

/// The reply to a one-shot request: `{state, keyring, outputs}`, as the harness has always written it. Fields the
/// reply does not read are ignored, as they always were.
fn one_shot_reply(object: &Map<String, Value>) -> Result<String, String> {
    let mut state = state_of(field(object, "state")?)?;
    let mut keys = Keyring::from_json(field(object, "keyring")?)?;
    let outputs = step_with(
        &mut state,
        &mut keys,
        field(object, "input")?,
        field(object, "env")?,
    )?;
    line_of(&json!({
        "state": value_of(&state)?,
        "keyring": keys.to_json(),
        "outputs": value_of(&outputs)?,
    }))
}

/// The request as a JSON object, or an error that says why it is not one.
fn request_object(text: &str) -> Result<Map<String, Value>, String> {
    let request: Value =
        serde_json::from_str(text).map_err(|error| format!("the input is not JSON: {error}"))?;
    match request {
        Value::Object(object) => Ok(object),
        _ => Err("the input is not a JSON object".to_string()),
    }
}

/// Refuses a request that carries a field its kind does not take, so a `start` with a `state` is an error.
fn only_fields(object: &Map<String, Value>, kind: &str, allowed: &[&str]) -> Result<(), String> {
    match object.keys().find(|key| !allowed.contains(&key.as_str())) {
        Some(extra) => Err(format!("a {kind} request does not take `{extra}`")),
        None => Ok(()),
    }
}

/// The field a request must carry.
fn field<'a>(object: &'a Map<String, Value>, name: &str) -> Result<&'a Value, String> {
    object
        .get(name)
        .ok_or_else(|| format!("the input has no `{name}`"))
}

/// The handle a request names under `key`: text that is not empty.
fn handle_of(object: &Map<String, Value>, key: &str) -> Result<String, String> {
    match field(object, key)?.as_str() {
        Some(handle) if !handle.is_empty() => Ok(handle.to_string()),
        _ => Err(format!("`{key}` must be a handle: text that is not empty")),
    }
}

/// A state in its JSON form.
fn state_of(value: &Value) -> Result<EngineState, String> {
    serde_json::from_value(value.clone()).map_err(|error| format!("state: {error}"))
}

/// A value in its JSON form. The engine's types always serialize, so the error is only for a bug.
fn value_of<T: Serialize>(value: &T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|error| error.to_string())
}

/// A reply as one line of JSON.
fn line_of(value: &Value) -> Result<String, String> {
    serde_json::to_string(value).map_err(|error| error.to_string())
}

/// Runs one step on the state and the keys, which change in place. The input and the env are parsed first, so a
/// request that does not parse runs no step.
fn step_with(
    state: &mut EngineState,
    keys: &mut Keyring,
    input: &Value,
    env: &Value,
) -> Result<Vec<Output>, String> {
    let input: Input =
        serde_json::from_value(input.clone()).map_err(|error| format!("input: {error}"))?;
    let env = env
        .as_object()
        .ok_or_else(|| "env is not a JSON object".to_string())?;
    let (now_ms, mut random) = env_of(env)?;
    Ok(step(
        state,
        keys,
        input,
        &mut Env {
            now_ms,
            random: &mut random,
        },
    ))
}

/// A step's clock and random stream, from its `env`. `nowMs` is a whole number of milliseconds that a JavaScript
/// number holds exactly. `random` is hex text, empty or missing for a step that draws no random bytes.
fn env_of(env: &Map<String, Value>) -> Result<(u64, FixedRandom), String> {
    let now_ms = env
        .get("nowMs")
        .and_then(Value::as_u64)
        .filter(|now| *now <= MAX_SAFE_MS)
        .ok_or_else(|| "env.nowMs is not a whole number of milliseconds".to_string())?;
    let random_hex = match env.get("random") {
        None | Some(Value::Null) => "",
        Some(Value::String(hex)) => hex.as_str(),
        Some(_) => return Err("env.random is not hex text".to_string()),
    };
    let random = FixedRandom::from_hex(random_hex)
        .map_err(|error| format!("env.random: {}", error.message))?;
    Ok((now_ms, random))
}

/// The device a start describes: its replayed log, records, clock and keys (`startDevice`), with the device id and
/// the storage generation the start gives. The scenario tests and the harness both build a device this way.
pub(super) fn start_of(start: &Value) -> Result<(EngineState, Keyring), String> {
    if !start.is_object() {
        return Err("start is not a JSON object".to_string());
    }
    let text = |name: &str| {
        start
            .get(name)
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("start.{name} is not text"))
    };
    let integer = |name: &str| {
        start
            .get(name)
            .and_then(Value::as_i64)
            .ok_or_else(|| format!("start.{name} is not a whole number"))
    };
    let log = start
        .get("log")
        .and_then(Value::as_array)
        .ok_or_else(|| "start.log is not an array".to_string())?
        .iter()
        .map(from_serde)
        .collect();
    let records = start
        .get("records")
        .and_then(Value::as_array)
        .ok_or_else(|| "start.records is not an array".to_string())?
        .iter()
        .map(|record| {
            serde_json::from_value::<RecordWire>(record.clone())
                .map(RecordWire::into_record)
                .map_err(|error| error.to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    let bundle = match start.get("bundle") {
        None | Some(Value::Null) => None,
        Some(bundle) => Some(BundleState {
            account_id: bundle
                .get("accountId")
                .and_then(Value::as_str)
                .ok_or_else(|| "start.bundle.accountId is not text".to_string())?
                .to_string(),
            trusted_signing_key: from_hex(
                bundle
                    .get("trustedSigningKey")
                    .and_then(Value::as_str)
                    .ok_or_else(|| "start.bundle.trustedSigningKey is not text".to_string())?,
            )
            .map_err(|error| error.message)?,
            last_seen_version: bundle
                .get("lastSeenVersion")
                .and_then(Value::as_i64)
                .ok_or_else(|| "start.bundle.lastSeenVersion is not a whole number".to_string())?,
        }),
    };
    let state = EngineState::from_parts(StateParts {
        me: text("me")?,
        space_id: text("spaceId")?,
        log,
        remembered: None,
        records,
        clock: text("clock")?,
        highest_seq: integer("highestSeq")?,
        first_pull: start
            .get("firstPull")
            .and_then(Value::as_bool)
            .ok_or_else(|| "start.firstPull is not a boolean".to_string())?,
        bundle,
        held: Vec::new(),
        quarantined: Vec::new(),
        pending: Vec::new(),
        device_id: optional_text(start, "deviceId")?,
        generation: optional_text(start, "generation")?,
        ..StateParts::default()
    })?;
    let keys = keyring_of(start)?;
    Ok((state, keys))
}

/// A text field that may be absent or null: `None` for either, `Some` for text, and an error for anything else.
fn optional_text(start: &Value, name: &str) -> Result<Option<String>, String> {
    match start.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(format!("start.{name} is not text or null")),
    }
}

/// The text of a field of a JSON object, or an error that names the field.
fn text_of<'a>(object: &'a Value, name: &str) -> Result<&'a str, String> {
    object
        .get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{name} is not text"))
}

/// The keyring a start describes: its X25519 private key, its epoch keys and, when the start has a `signer`, the
/// account's identity. The identity's public keys are derived here from the private keys with the core's own
/// functions, so a start carries secrets only.
fn keyring_of(start: &Value) -> Result<Keyring, String> {
    let mut keyring = json!({
        "x25519": start.get("x25519").cloned().unwrap_or(Value::Null),
        "keys": start.get("keys").cloned().unwrap_or(Value::Null),
    });
    if let Some(signer) = start.get("signer").filter(|signer| !signer.is_null()) {
        let signer_text =
            |name: &str| text_of(signer, name).map_err(|e| format!("start.signer: {e}"));
        if signer_text("accountId")? != text_of(start, "me")? {
            return Err("start.signer.accountId is not start.me".to_string());
        }
        let seed_hex = signer_text("ed25519Seed")?;
        let seed = from_hex(seed_hex)
            .map_err(|error| format!("start.signer.ed25519Seed: {}", error.message))?;
        let ed25519_public = ed25519_public_key(&seed)
            .map_err(|error| format!("start.signer.ed25519Seed: {}", error.message))?;
        let x25519_private = from_hex(text_of(start, "x25519")?)
            .map_err(|error| format!("start.x25519: {}", error.message))?;
        let x25519_public = x25519_public_key(&x25519_private)
            .map_err(|error| format!("start.x25519: {}", error.message))?;
        keyring["identity"] = json!({
            "ed25519Seed": seed_hex,
            "ed25519Public": to_hex(&ed25519_public),
            "x25519Public": to_hex(&x25519_public),
        });
    }
    Keyring::from_json(&keyring)
}

/// Serves a session over a stream: one request per line in, one reply per line out, flushed after each reply, until
/// the input ends. A line that is not UTF-8, or that is malformed, gets an `{error}` reply and the loop goes on, so
/// only a failure to read or write the stream ends it.
pub fn run_lines<R: BufRead, W: Write>(mut input: R, mut output: W) -> std::io::Result<()> {
    let mut session = Session::default();
    let mut line = Vec::new();
    loop {
        line.clear();
        if input.read_until(b'\n', &mut line)? == 0 {
            return Ok(());
        }
        if line.last() == Some(&b'\n') {
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
        }
        let reply = match std::str::from_utf8(&line) {
            Ok(text) => session.answer(text),
            Err(error) => json!({ "error": format!("the line is not UTF-8: {error}") }).to_string(),
        };
        output.write_all(reply.as_bytes())?;
        output.write_all(b"\n")?;
        output.flush()?;
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::super::scenarios::{expanded, read_scenario};
    use super::*;

    /// A request for one step of a scenario, built from its expanded start.
    fn request_for(start: &Value, input: Value) -> Value {
        let (state, keys) = start_of(start).unwrap();
        json!({
            "state": serde_json::to_value(&state).unwrap(),
            "keyring": keys.to_json(),
            "input": input,
            "env": { "nowMs": start["nowMs"], "random": "" },
        })
    }

    #[test]
    fn run_step_json_gives_the_outputs_and_state_that_step_gives() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let response = scenario["steps"][0]["response"].clone();
        let request = request_for(
            start,
            json!({ "step": "pull", "response": response.clone() }),
        );
        let reply: Value = serde_json::from_str(&run_step_json(&request.to_string()).unwrap())
            .expect("the reply is JSON");

        let (mut state, mut keys) = start_of(start).unwrap();
        let mut random = FixedRandom::new(&[]);
        let outputs = step(
            &mut state,
            &mut keys,
            Input::Pull { response },
            &mut Env {
                now_ms: start["nowMs"].as_u64().unwrap(),
                random: &mut random,
            },
        );
        assert_eq!(reply["outputs"], serde_json::to_value(&outputs).unwrap());
        assert_eq!(reply["state"], serde_json::to_value(&state).unwrap());
        assert_eq!(reply["keyring"], keys.to_json());
    }

    #[test]
    fn a_malformed_request_is_an_error_and_never_a_panic() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let good = request_for(&scenario["start"], json!({ "step": "unavailable" }));
        assert!(run_step_json(&good.to_string()).is_ok());

        let mut cases: Vec<(&str, String)> = vec![
            ("not JSON", "{".to_string()),
            ("not an object", json!([1, 2]).to_string()),
        ];
        let mut missing_state = good.clone();
        missing_state.as_object_mut().unwrap().remove("state");
        cases.push(("no state", missing_state.to_string()));
        let mut number_state = good.clone();
        number_state["state"] = json!(5);
        cases.push(("state is a number", number_state.to_string()));
        let mut bad_clock = good.clone();
        bad_clock["state"]["clock"] = json!("nope");
        cases.push(("state with a bad clock", bad_clock.to_string()));
        let mut empty_log = good.clone();
        empty_log["state"]["log"] = json!([]);
        cases.push(("a log that does not replay", empty_log.to_string()));
        let mut short_key = good.clone();
        short_key["keyring"]["x25519"] = json!("11");
        cases.push(("a key of the wrong length", short_key.to_string()));
        let mut unknown_step = good.clone();
        unknown_step["input"] = json!({ "step": "teleport" });
        cases.push(("an unknown step", unknown_step.to_string()));
        let mut no_step = good.clone();
        no_step["input"] = json!({});
        cases.push(("an input with no step", no_step.to_string()));
        let mut no_time = good.clone();
        no_time["env"] = json!({ "random": "" });
        cases.push(("env with no time", no_time.to_string()));
        let mut fractional_time = good.clone();
        fractional_time["env"]["nowMs"] = json!(1.5);
        cases.push(("a fractional time", fractional_time.to_string()));
        let mut huge_time = good.clone();
        huge_time["env"]["nowMs"] = json!(u64::MAX);
        cases.push(("a time past 2^53", huge_time.to_string()));
        let mut random_text = good.clone();
        random_text["env"]["random"] = json!("xyz");
        cases.push(("random that is not hex", random_text.to_string()));

        for (label, text) in cases {
            let result = std::panic::catch_unwind(|| run_step_json(&text));
            assert!(
                matches!(result, Ok(Err(_))),
                "{label}: expected an error, and no panic"
            );
        }
    }

    #[test]
    fn hostile_relay_input_gets_a_reply_and_never_an_error() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let hostile = [
            json!(null),
            json!("pull"),
            json!([]),
            json!({ "changes": 5, "cursor": 1, "more": false }),
            json!({ "changes": [], "cursor": -1, "more": false }),
            json!({ "changes": [{ "seq": 1e300 }], "cursor": 1, "more": false }),
            json!({ "changes": [], "cursor": 9007199254740993u64, "more": true }),
            json!({ "changes": [{}], "cursor": 4, "more": false }),
            json!({ "changes": [], "cursor": 4, "more": "yes" }),
        ];
        for response in hostile {
            let request = request_for(
                &scenario["start"],
                json!({ "step": "pull", "response": response.clone() }),
            );
            let reply = run_step_json(&request.to_string());
            assert!(reply.is_ok(), "{response} gave {reply:?}");
        }
        let refused = request_for(
            &scenario["start"],
            json!({ "step": "pull", "response": { "changes": [], "cursor": 4, "more": "yes" } }),
        );
        let reply: Value =
            serde_json::from_str(&run_step_json(&refused.to_string()).unwrap()).unwrap();
        assert_eq!(
            reply["outputs"],
            json!([{ "kind": "verdict", "verdict": "refused", "problem": "bad-field" }]),
        );
    }

    #[test]
    fn a_state_may_leave_out_its_remembered_head_and_known_heads() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let (state, _keys) = start_of(&scenario["start"]).unwrap();
        let mut wire = serde_json::to_value(&state).unwrap();
        wire.as_object_mut().unwrap().remove("remembered");
        wire.as_object_mut().unwrap().remove("knownHeads");
        let derived: EngineState = serde_json::from_value(wire).unwrap();
        assert_eq!(derived, state, "a start derives the same head and hashes");
    }

    #[test]
    fn a_state_survives_a_json_round_trip_in_the_middle_of_a_sync() {
        let file = read_scenario("t9-first-pull-exempt-once.json");
        let scenario = expanded(&file).unwrap();
        let (mut state, mut keys) = start_of(&scenario["start"]).unwrap();
        let mut random = FixedRandom::new(&[]);
        step(
            &mut state,
            &mut keys,
            Input::Pull {
                response: scenario["steps"][0]["response"].clone(),
            },
            &mut Env {
                now_ms: scenario["start"]["nowMs"].as_u64().unwrap(),
                random: &mut random,
            },
        );
        assert!(
            !state.pending.is_empty(),
            "a page with more to come holds its candidates for the sync"
        );
        let text = serde_json::to_string(&state).unwrap();
        let back: EngineState = serde_json::from_str(&text).unwrap();
        assert_eq!(back, state);
        assert_eq!(serde_json::to_string(&back).unwrap(), text);
    }

    #[test]
    fn a_state_whose_known_heads_disagree_with_its_log_is_refused() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let (state, _keys) = start_of(&scenario["start"]).unwrap();
        let mut wire = serde_json::to_value(&state).unwrap();
        wire["knownHeads"] = json!(["00".repeat(32)]);
        let error = serde_json::from_value::<EngineState>(wire).unwrap_err();
        assert!(error.to_string().contains("knownHeads"), "{error}");
    }

    /// `depth` nested one-item arrays around a string.
    fn nested(depth: usize) -> Value {
        let mut value = json!("x");
        for _ in 0..depth {
            value = json!([value]);
        }
        value
    }

    #[test]
    fn a_value_at_the_depth_cap_reloads_and_a_deeper_one_is_refused() {
        use super::super::pull::{MAX_VALUE_DEPTH, too_deep};
        use crate::sync::core::merge::RecordState;
        use crate::sync::core::record_plaintext::from_serde;
        assert!(!too_deep(&from_serde(&nested(MAX_VALUE_DEPTH))));
        assert!(too_deep(&from_serde(&nested(MAX_VALUE_DEPTH + 1))));

        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let (mut state, mut keys) = start_of(&scenario["start"]).unwrap();
        let mut fields = std::collections::BTreeMap::new();
        fields.insert(
            "deep".to_string(),
            (from_serde(&nested(MAX_VALUE_DEPTH)), state.clock.clone()),
        );
        state.put_record(RecordState {
            record_type: "t".to_string(),
            id: "deep".to_string(),
            fields,
        });
        let text = serde_json::to_string(&state).unwrap();
        let back: EngineState =
            serde_json::from_str(&text).expect("a state at the cap loads again");
        assert_eq!(back, state);

        let mut random = FixedRandom::new(&[]);
        let outputs = step(
            &mut state,
            &mut keys,
            Input::Edit {
                record_type: "t".to_string(),
                id: "deeper".to_string(),
                field: "deep".to_string(),
                value: nested(MAX_VALUE_DEPTH + 1),
            },
            &mut Env {
                now_ms: scenario["start"]["nowMs"].as_u64().unwrap(),
                random: &mut random,
            },
        );
        assert_eq!(
            serde_json::to_value(&outputs).unwrap(),
            json!([{"kind": "verdict", "verdict": "refused", "problem": "invalid-input"}])
        );
        assert!(
            state.record("t", "deeper").is_none(),
            "a refused edit changes nothing"
        );
    }

    #[test]
    fn a_state_remembering_a_head_other_than_its_log_is_refused() {
        let file = read_scenario("t9-mass-delete-held.json");
        let scenario = expanded(&file).unwrap();
        let (state, _keys) = start_of(&scenario["start"]).unwrap();
        let mut wire = serde_json::to_value(&state).unwrap();
        let n = wire["remembered"]["n"].as_f64().unwrap();
        wire["remembered"]["n"] = json!(n - 1.0);
        assert!(serde_json::from_value::<EngineState>(wire).is_err());
    }

    #[test]
    fn an_owners_deletion_notice_clears_records_held_pending_and_quarantined() {
        use super::super::state::{Candidate, ChangeKind};
        let file = read_scenario("t2-deletion-notice-from-owner.json");
        let scenario = expanded(&file).unwrap();
        let (mut state, mut keys) = start_of(&scenario["start"]).unwrap();
        let record = state
            .records
            .first()
            .cloned()
            .expect("the scenario starts with records");
        state.held.push(90);
        state.quarantined.push(91);
        state.pending.push(Candidate {
            seq: 92,
            author: "acc-bo".to_string(),
            kind: ChangeKind::Change,
            record,
            blind: String::new(),
            cause: None,
            head_n: None,
        });
        let mut random = FixedRandom::new(&[]);
        let outputs = step(
            &mut state,
            &mut keys,
            Input::Deletion {
                notice: scenario["steps"][0]["notice"].clone(),
            },
            &mut Env {
                now_ms: scenario["start"]["nowMs"].as_u64().unwrap(),
                random: &mut random,
            },
        );
        assert_eq!(
            serde_json::to_value(&outputs).unwrap(),
            json!([{"kind": "verdict", "verdict": "applied"}])
        );
        assert!(state.records.is_empty());
        assert!(state.held.is_empty());
        assert!(state.pending.is_empty());
        assert!(state.quarantined.is_empty());
    }

    /// The start of a scenario, with the account `me` as its signer and a device id, as a set-up device has, and
    /// the storage generation `generation`.
    fn set_up_start(scenario: &Value, generation: Value) -> Value {
        let mut start = scenario["start"].clone();
        start["signer"] = json!({ "accountId": start["me"], "ed25519Seed": "44".repeat(32) });
        start["deviceId"] = json!("0123456789abcdef");
        start["generation"] = generation;
        start
    }

    /// A reply, parsed. A reply that is not JSON fails the test.
    fn parsed(reply: &str) -> Value {
        serde_json::from_str(reply).expect("the reply is JSON")
    }

    /// The message of an error reply. Any other reply fails the test.
    fn error_of(reply: &str) -> String {
        parsed(reply)["error"]
            .as_str()
            .unwrap_or_else(|| panic!("expected an error reply, got {reply}"))
            .to_string()
    }

    /// The request that keeps a started device under `handle`.
    fn load_request(handle: &str, started: &Value) -> String {
        json!({ "load": handle, "state": started["state"], "keyring": started["keyring"] })
            .to_string()
    }

    #[test]
    fn a_start_gives_the_state_and_keyring_that_a_one_shot_step_runs_on() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let started = parsed(&run_step_json(&json!({ "start": start }).to_string()).unwrap());
        assert!(started["state"].is_object(), "{started}");
        assert!(started["keyring"].is_object(), "{started}");
        assert!(started.get("outputs").is_none(), "a start runs no step");

        let request = json!({
            "state": started["state"],
            "keyring": started["keyring"],
            "input": { "step": "sync-now" },
            "env": { "nowMs": start["nowMs"], "random": "" },
        });
        let reply = parsed(&run_step_json(&request.to_string()).unwrap());
        assert_eq!(
            reply["outputs"],
            json!([{ "kind": "request", "request": { "request": "pull", "cursor": start["highestSeq"] } }]),
        );
        assert_eq!(
            reply["state"], started["state"],
            "a sync request changes no state"
        );
        assert_eq!(reply["keyring"], started["keyring"]);
    }

    #[test]
    fn a_device_set_up_with_a_signer_and_a_device_id_edits_and_sends_a_push() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = set_up_start(&scenario, Value::Null);
        let now_ms = start["nowMs"].clone();
        let mut session = Session::default();
        let started = parsed(&session.answer(&json!({ "start": start }).to_string()));
        assert_eq!(started["state"]["deviceId"], json!("0123456789abcdef"));
        let loaded = session.answer(&load_request("ana", &started));
        assert_eq!(parsed(&loaded), json!({ "ok": true }));

        let edit = json!({
            "handle": "ana",
            "input": { "step": "edit", "type": "transaction", "id": "t1", "field": "memo", "value": "lunch" },
            "env": { "nowMs": now_ms, "random": "" },
        });
        let edited = parsed(&session.answer(&edit.to_string()));
        assert_eq!(
            edited["outputs"],
            json!([{ "kind": "verdict", "verdict": "applied" }])
        );
        assert!(edited["state"].is_object(), "an edit changes the state");
        assert!(
            edited.get("keyring").is_none(),
            "an edit leaves the keyring as it was"
        );

        // One record is dirty, so the batch draws one 24-byte nonce for it.
        let push = json!({
            "handle": "ana",
            "input": { "step": "prepare-push" },
            "env": { "nowMs": now_ms, "random": "ab".repeat(24) },
        });
        let pushed = parsed(&session.answer(&push.to_string()));
        assert!(
            pushed["state"].is_object(),
            "a batch in flight changes the state"
        );
        let sent = pushed["outputs"]
            .as_array()
            .unwrap()
            .iter()
            .any(|output| output["request"]["request"] == "push");
        assert!(sent, "a push request is among the outputs: {pushed}");
    }

    #[test]
    fn a_start_with_a_foreign_signer_a_bad_id_a_bad_generation_or_a_state_is_refused() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let answer =
            |start: Value| Session::default().answer(&json!({ "start": start }).to_string());

        let mut other_account = set_up_start(&scenario, Value::Null);
        other_account["signer"]["accountId"] = json!("acc-someone-else");
        assert!(error_of(&answer(other_account)).contains("accountId"));

        let mut upper_device = set_up_start(&scenario, Value::Null);
        upper_device["deviceId"] = json!("0123456789ABCDEF");
        assert!(error_of(&answer(upper_device)).contains("device id"));

        let bad_generation = set_up_start(&scenario, json!("not-hex"));
        assert!(error_of(&answer(bad_generation)).contains("generation"));
        let number_generation = set_up_start(&scenario, json!(7));
        assert!(error_of(&answer(number_generation)).contains("generation"));
        assert!(error_of(&answer(json!(5))).contains("not a JSON object"));

        let with_state = json!({ "start": scenario["start"], "state": {} });
        assert!(
            run_step_json(&with_state.to_string())
                .unwrap_err()
                .contains("`state`")
        );
        let mut session = Session::default();
        assert!(error_of(&session.answer(&with_state.to_string())).contains("`state`"));
        let with_input = json!({ "start": scenario["start"], "input": { "step": "unavailable" } });
        assert!(error_of(&session.answer(&with_input.to_string())).contains("`input`"));
    }

    #[test]
    fn run_lines_answers_each_line_in_order_and_goes_on_past_the_bad_ones() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let one_step = request_for(start, json!({ "step": "unavailable" }));
        let mut input = Vec::new();
        input.extend_from_slice(format!("{}\n", json!({ "start": start })).as_bytes());
        input.extend_from_slice(b"{\n");
        input.extend_from_slice(b"\n");
        input.extend_from_slice(b"\xff\xfe\n");
        input.extend_from_slice(format!("{one_step}\r\n").as_bytes());
        let mut output = Vec::new();
        run_lines(Cursor::new(input), &mut output).expect("the input ends cleanly");
        let text = String::from_utf8(output).unwrap();
        let replies: Vec<&str> = text.lines().collect();
        assert_eq!(replies.len(), 5, "{text}");
        assert!(parsed(replies[0])["state"].is_object());
        assert!(error_of(replies[1]).contains("not JSON"));
        assert!(error_of(replies[2]).contains("empty"));
        assert!(error_of(replies[3]).contains("UTF-8"));
        assert!(parsed(replies[4])["outputs"].is_array());
    }

    #[test]
    fn a_handle_step_gives_the_outputs_and_state_that_the_one_shot_step_gives() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let input = json!({ "step": "pull", "response": scenario["steps"][0]["response"] });
        let request = request_for(start, input.clone());
        let one_shot = parsed(&run_step_json(&request.to_string()).unwrap());

        let mut session = Session::default();
        let started = parsed(&session.answer(&json!({ "start": start }).to_string()));
        session.answer(&load_request("d", &started));
        let stepping = json!({ "handle": "d", "input": input, "env": request["env"] });
        let stepped = parsed(&session.answer(&stepping.to_string()));
        assert_eq!(stepped["outputs"], one_shot["outputs"]);
        let state_changed = one_shot["state"] != started["state"];
        let keyring_changed = one_shot["keyring"] != started["keyring"];
        assert_eq!(stepped.get("state").is_some(), state_changed);
        assert_eq!(stepped.get("keyring").is_some(), keyring_changed);
        assert_eq!(
            stepped.get("state").unwrap_or(&started["state"]),
            &one_shot["state"]
        );
        assert_eq!(
            stepped.get("keyring").unwrap_or(&started["keyring"]),
            &one_shot["keyring"]
        );

        let unchanged = json!({
            "handle": "d",
            "input": { "step": "unavailable" },
            "env": { "nowMs": start["nowMs"], "random": "" },
        });
        assert_eq!(
            parsed(&session.answer(&unchanged.to_string())),
            json!({ "outputs": [{ "kind": "verdict", "verdict": "warned", "problem": "unavailable" }] }),
            "a step that changes nothing replies with its outputs only",
        );
    }

    #[test]
    fn a_handle_step_that_opens_a_key_replies_with_the_keyring() {
        let file = read_scenario("t5-envelope-key-not-committed.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let first = &scenario["steps"][0];
        let input =
            json!({ "step": "envelope", "epoch": first["epoch"], "envelope": first["envelope"] });
        let env = json!({ "nowMs": start["nowMs"], "random": "" });

        let mut session = Session::default();
        let started = parsed(&session.answer(&json!({ "start": start }).to_string()));
        session.answer(&load_request("d", &started));
        let opened = parsed(
            &session.answer(&json!({ "handle": "d", "input": input, "env": env }).to_string()),
        );
        assert_eq!(
            opened["outputs"],
            json!([{ "kind": "verdict", "verdict": "applied" }])
        );
        assert_eq!(opened["keyring"]["keys"][0]["epoch"], json!(1), "{opened}");

        let one_shot = parsed(&run_step_json(&request_for(start, input).to_string()).unwrap());
        assert_eq!(opened["keyring"], one_shot["keyring"]);
    }

    #[test]
    fn a_step_on_a_handle_never_loaded_or_dropped_is_an_error_and_a_drop_is_always_ok() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = &scenario["start"];
        let step_on = |handle: &str| {
            json!({
                "handle": handle,
                "input": { "step": "unavailable" },
                "env": { "nowMs": start["nowMs"], "random": "" },
            })
            .to_string()
        };
        let mut session = Session::default();
        assert!(error_of(&session.answer(&step_on("never"))).contains("`never`"));

        let started = parsed(&session.answer(&json!({ "start": start }).to_string()));
        session.answer(&load_request("d", &started));
        assert!(parsed(&session.answer(&step_on("d")))["outputs"].is_array());
        let dropped = session.answer(&json!({ "drop": "d" }).to_string());
        assert_eq!(parsed(&dropped), json!({ "ok": true }));
        assert!(error_of(&session.answer(&step_on("d"))).contains("`d`"));
        let unknown = session.answer(&json!({ "drop": "never" }).to_string());
        assert_eq!(parsed(&unknown), json!({ "ok": true }));
    }

    #[test]
    fn a_signer_gives_the_identity_the_public_keys_the_core_derives() {
        let file = read_scenario("t10-clock-ahead.json");
        let scenario = expanded(&file).unwrap();
        let start = set_up_start(&scenario, Value::Null);
        let (_state, keys) = start_of(&start).unwrap();
        let keyring = keys.to_json();
        let identity = &keyring["identity"];
        assert_eq!(identity["ed25519Seed"], json!("44".repeat(32)));
        let ed25519_public = ed25519_public_key(&[0x44; 32]).unwrap();
        assert_eq!(identity["ed25519Public"], json!(to_hex(&ed25519_public)));
        let x25519_private = from_hex(start["x25519"].as_str().unwrap()).unwrap();
        let x25519_public = x25519_public_key(&x25519_private).unwrap();
        assert_eq!(identity["x25519Public"], json!(to_hex(&x25519_public)));
    }
}
