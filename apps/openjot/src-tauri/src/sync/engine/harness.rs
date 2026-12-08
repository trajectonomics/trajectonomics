//! The stdio harness's library side (OpenJot ADR 0024, decision 9; root ADR 0008, decision 2). One JSON
//! request in, one step run, one JSON reply out, on one line. The binary `sync-step` is a thin wrapper that
//! reads stdin and writes stdout, so the tests drive this same function in-process.
//!
//! The request is `{state, keyring, input, env: {nowMs, random}}`. `state` is the state's JSON form,
//! `input` is an [`Input`], and `random` is the hex of a fixed random stream (empty when the step draws
//! none). `keyring` carries the device's secrets, so the harness is a test tool, never a path the app
//! ships. The reply is `{state, keyring, outputs}`.

use serde_json::{Value, json};

use super::state::EngineState;
use super::{Env, Input, Keyring, step};
use crate::sync::core::bytes::FixedRandom;

/// The largest time a JavaScript number holds exactly, 2^53 − 1 milliseconds.
const MAX_SAFE_MS: u64 = (1 << 53) - 1;

/// Runs one step from its JSON request and returns the reply, on one line. A malformed request is an `Err`
/// that names the part that is wrong. A hostile relay message in `input` is not an error: it gets verdicts.
pub fn run_step_json(input: &str) -> Result<String, String> {
    let request: Value =
        serde_json::from_str(input).map_err(|error| format!("the input is not JSON: {error}"))?;
    let object = request
        .as_object()
        .ok_or_else(|| "the input is not a JSON object".to_string())?;
    let part = |name: &str| {
        object
            .get(name)
            .ok_or_else(|| format!("the input has no `{name}`"))
    };
    let mut state: EngineState = serde_json::from_value(part("state")?.clone())
        .map_err(|error| format!("state: {error}"))?;
    let mut keys = Keyring::from_json(part("keyring")?)?;
    let input: Input = serde_json::from_value(part("input")?.clone())
        .map_err(|error| format!("input: {error}"))?;
    let env = part("env")?
        .as_object()
        .ok_or_else(|| "env is not a JSON object".to_string())?;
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
    let mut random = FixedRandom::from_hex(random_hex)
        .map_err(|error| format!("env.random: {}", error.message))?;
    let outputs = step(
        &mut state,
        &mut keys,
        input,
        &mut Env {
            now_ms,
            random: &mut random,
        },
    );
    let reply = json!({
        "state": serde_json::to_value(&state).map_err(|error| error.to_string())?,
        "keyring": keys.to_json(),
        "outputs": outputs,
    });
    serde_json::to_string(&reply).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::super::scenarios::{expanded, read_scenario, start_of};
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
            restore: false,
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
}
