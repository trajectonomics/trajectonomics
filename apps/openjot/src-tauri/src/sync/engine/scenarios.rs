//! The hostile-relay scenarios of `packages/sync-core/vectors/scenarios/`, replayed through the engine
//! (root ADR 0008, layer 4). Each scenario's inputs are expanded over `log-fixtures.json` by the
//! vectors' own expander, then its steps run in order on a fresh device. Every step's verdicts and the
//! scenario's end state must equal what the reference device wrote (`scripts/vectors/scenario-device.ts`).
//! A mismatch names the file, the step and both sides. A `time` step sets the clock the later steps read (the
//! runner's environment): it gives no verdicts and runs no engine input.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use super::convert::to_serde;
use super::end_state::end_state;
use super::harness::start_of;
use super::state::EngineState;
use super::{Env, Input, Output, step};
use crate::sync::core::bytes::{FixedRandom, from_hex};
use crate::sync::core::invite::{JoinCheck, check_join_request};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::vectors::{VECTORS, expand_inputs};

/// The directory of the scenario files.
fn scenario_dir() -> PathBuf {
    Path::new(VECTORS).join("scenarios")
}

fn read_json(path: &Path) -> Result<Value, String> {
    let text = fs::read_to_string(path)
        .map_err(|error| format!("cannot read {}: {error}", path.display()))?;
    serde_json::from_str(&text).map_err(|error| format!("{} is not JSON: {error}", path.display()))
}

/// A scenario file, as the test reads it.
pub(super) fn read_scenario(name: &str) -> Value {
    read_json(&scenario_dir().join(name)).unwrap()
}

/// A scenario's `start` and `steps`, expanded over `log-fixtures.json` (`expandInputs`). Its `expect` is
/// written as the reference device wrote it, so it is not expanded.
pub(super) fn expanded(file: &Value) -> Result<Value, String> {
    let fixtures = read_json(&Path::new(VECTORS).join("log-fixtures.json"))?;
    let defs = from_serde(
        fixtures
            .get("logs")
            .ok_or_else(|| "log-fixtures.json has no logs".to_string())?,
    );
    let inputs = from_serde(&json!({ "start": file["start"], "steps": file["steps"] }));
    Ok(to_serde(&expand_inputs(&inputs, &defs)))
}

/// A scenario step as an [`Input`]: a client's edit or recheck, or the relay's message of the named kind. A `time`
/// step is not an input (see [`is_clock_step`]).
fn input_of(step: &Value) -> Result<Input, String> {
    let payload = |name: &str| step.get(name).cloned().unwrap_or(Value::Null);
    let text = |name: &str| {
        step.get(name)
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("a step's {name} is not text"))
    };
    match step.get("client").and_then(Value::as_str) {
        Some("edit") => {
            return Ok(Input::Edit {
                record_type: text("type")?,
                id: text("id")?,
                field: text("field")?,
                value: payload("value"),
            });
        }
        Some("recheck") => return Ok(Input::Recheck),
        Some("approve") => return Ok(Input::Approve),
        Some(other) => return Err(format!("there is no client step named {other:?}")),
        None => {}
    }
    Ok(match step.get("relay").and_then(Value::as_str) {
        Some("pull") => Input::Pull {
            response: payload("response"),
        },
        Some("log") => Input::Log {
            entries: payload("entries"),
        },
        Some("deletion") => Input::Deletion {
            notice: payload("notice"),
        },
        Some("envelope") => Input::Envelope {
            epoch: payload("epoch"),
            envelope: payload("envelope"),
        },
        Some("bundle") => Input::Bundle {
            bundle: payload("bundle"),
        },
        Some("unavailable") => Input::Unavailable,
        Some("space-deleted") => Input::SpaceDeleted,
        Some("generation") => Input::Generation {
            generation: Some(text("generation")?),
        },
        other => return Err(format!("there is no step named {other:?}")),
    })
}

/// True for a `time` step: the runner's clock moves, and no engine input runs.
fn is_clock_step(step: &Value) -> bool {
    step.get("client").and_then(Value::as_str) == Some("time")
}

/// True for a `join-request` step: the relay delivers a join request for an open invite, checked by
/// `check_join_request` (ADR 0010, decision 3) and not by the engine.
fn is_join_request_step(step: &Value) -> bool {
    step.get("relay").and_then(Value::as_str) == Some("join-request")
}

/// A join-request step's verdict, as the reference device's `joinRequestStep` gives it. A deleted space warns
/// `space-deleted`, as every relay input does. A malformed secret is named, and a non-hex one decodes to no bytes
/// so the check refuses it as `bad-shape` instead of erroring.
fn join_request_outputs(state: &EngineState, step: &Value) -> Result<Vec<Output>, String> {
    if state.deleted {
        return Ok(vec![Output::warned("space-deleted")]);
    }
    let secret = step
        .get("secret")
        .and_then(Value::as_str)
        .ok_or_else(|| "a join-request step's secret is not text".to_string())?;
    let secret_bytes = from_hex(secret).unwrap_or_default();
    let request = step.get("request").map(from_serde);
    Ok(
        match check_join_request(&secret_bytes, &state.space_id, request.as_ref()) {
            Ok(JoinCheck::Verified { .. }) => vec![Output::applied(None)],
            Ok(JoinCheck::Refused(problem)) => vec![Output::refused(None, problem.as_str())],
            Err(error) => vec![Output::refused(None, error.code.as_str())],
        },
    )
}

/// The clock a `time` step sets for the steps after it (the runner's environment, not an engine input).
fn clock_of(step: &Value) -> Result<u64, String> {
    step.get("nowMs")
        .and_then(Value::as_u64)
        .ok_or_else(|| "a time step's nowMs is not a whole number".to_string())
}

/// A step's verdicts as the vectors write them: `{verdict, seq?, problem?}`. The other outputs (a request, a
/// problem, the records a sync applied) are not verdicts, so they are left out.
fn verdicts_json(outputs: &[Output]) -> Value {
    Value::Array(
        outputs
            .iter()
            .filter_map(|output| {
                let Output::Verdict {
                    verdict,
                    seq,
                    problem,
                } = output
                else {
                    return None;
                };
                let mut object = Map::new();
                object.insert("verdict".to_string(), json!(verdict));
                if let Some(seq) = seq {
                    object.insert("seq".to_string(), json!(seq));
                }
                if let Some(problem) = problem {
                    object.insert("problem".to_string(), json!(problem));
                }
                Some(Value::Object(object))
            })
            .collect(),
    )
}

/// Replays one scenario and returns how many steps it ran, or the first way it differs from the
/// reference device's verdicts and end state.
fn run_scenario(name: &str, file: &Value) -> Result<usize, String> {
    let scenario = expanded(file).map_err(|error| format!("{name}: {error}"))?;
    let (mut state, mut keys) =
        start_of(&scenario["start"]).map_err(|error| format!("{name}: start: {error}"))?;
    let now_ms = scenario["start"]["nowMs"]
        .as_u64()
        .ok_or_else(|| format!("{name}: start.nowMs is not a whole number"))?;
    let mut random = FixedRandom::new(&[]);
    let mut env = Env {
        now_ms,
        random: &mut random,
    };
    let steps = scenario["steps"]
        .as_array()
        .ok_or_else(|| format!("{name}: steps is not an array"))?;
    let expected_steps = file["expect"]["steps"]
        .as_array()
        .ok_or_else(|| format!("{name}: expect.steps is not an array"))?;
    if expected_steps.len() != steps.len() {
        return Err(format!(
            "{name}: {} steps, but expect.steps has {}",
            steps.len(),
            expected_steps.len()
        ));
    }
    for (index, relay_step) in steps.iter().enumerate() {
        let outputs = if is_clock_step(relay_step) {
            env.now_ms = clock_of(relay_step)
                .map_err(|error| format!("{name}: step {index}: {error}"))?;
            Vec::new()
        } else if is_join_request_step(relay_step) {
            join_request_outputs(&state, relay_step)
                .map_err(|error| format!("{name}: step {index}: {error}"))?
        } else {
            let input = input_of(relay_step)
                .map_err(|error| format!("{name}: step {index}: {error}"))?;
            step(&mut state, &mut keys, input, &mut env)
        };
        let actual = verdicts_json(&outputs);
        if actual != expected_steps[index] {
            return Err(format!(
                "{name}: step {index}: expected verdicts {}, actual {actual}",
                expected_steps[index]
            ));
        }
    }
    let actual_state = serde_json::to_value(
        end_state(&state, &keys).map_err(|error| format!("{name}: end state: {error}"))?,
    )
    .map_err(|error| format!("{name}: end state: {error}"))?;
    if actual_state != file["expect"]["state"] {
        return Err(format!(
            "{name}: end state differs\n  expected {}\n  actual   {actual_state}",
            file["expect"]["state"]
        ));
    }
    Ok(steps.len())
}

/// Every scenario file runs and matches the reference device. The untested list has no start, so it
/// is checked for its own shape and skipped.
#[test]
fn every_scenario_gives_the_reference_verdicts_and_end_state() {
    let dir = scenario_dir();
    let mut names: Vec<String> = fs::read_dir(&dir)
        .unwrap_or_else(|error| panic!("cannot list {}: {error}", dir.display()))
        .filter_map(Result::ok)
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "json"))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    names.sort();

    let untested = read_json(&dir.join("untested.json")).unwrap();
    assert!(
        untested["untested"].is_array(),
        "untested.json has no untested array"
    );
    let scenarios: Vec<String> = names
        .into_iter()
        .filter(|name| name != "untested.json")
        .collect();
    assert!(!scenarios.is_empty(), "no scenario files were found");

    let mut ran = 0;
    let mut total_steps = 0;
    let mut failures = Vec::new();
    for name in &scenarios {
        let file = read_json(&dir.join(name)).unwrap();
        let id = name.trim_end_matches(".json");
        assert_eq!(
            file["id"].as_str(),
            Some(id),
            "{name}: its id is not its file name"
        );
        ran += 1;
        match run_scenario(name, &file) {
            Ok(steps) => {
                total_steps += steps;
                println!(
                    "{name}: {steps} steps, every verdict and the end state match the reference"
                );
            }
            Err(message) => failures.push(message),
        }
    }
    println!(
        "{ran} scenarios ran, {total_steps} steps in all, {} differ from the reference",
        failures.len()
    );
    assert!(
        failures.is_empty(),
        "scenarios that differ from the reference device:\n{}",
        failures.join("\n")
    );
    assert_eq!(
        ran,
        scenarios.len(),
        "every scenario file, except untested.json, must run"
    );
}

/// A malformed step is named, never run: an unknown client step, an edit or a generation without its text, and a
/// `time` step whose `nowMs` is not a whole number, which a replay reports with the scenario and the step.
#[test]
fn a_malformed_step_is_named_and_not_run() {
    let named = |step: Value| input_of(&step).unwrap_err();
    assert_eq!(
        named(json!({ "client": "fly" })),
        "there is no client step named \"fly\""
    );
    assert_eq!(
        named(json!({ "client": "edit", "id": "t1" })),
        "a step's type is not text"
    );
    assert_eq!(
        named(json!({ "relay": "generation" })),
        "a step's generation is not text"
    );
    assert!(is_clock_step(&json!({ "client": "time", "nowMs": 5 })));
    assert!(!is_clock_step(&json!({ "client": "recheck" })));
    assert!(is_join_request_step(
        &json!({ "relay": "join-request", "secret": "", "request": {} })
    ));
    let mut join = read_scenario("t10-clock-ahead-released.json");
    join["steps"] = json!([{ "relay": "join-request", "request": {} }]);
    join["expect"]["steps"] = json!([[]]);
    let error = run_scenario("bad-join.json", &join).unwrap_err();
    assert_eq!(
        error,
        "bad-join.json: step 0: a join-request step's secret is not text"
    );
    let mut file = read_scenario("t10-clock-ahead-released.json");
    file["steps"] = json!([{ "client": "time", "nowMs": -1 }]);
    file["expect"]["steps"] = json!([[]]);
    let error = run_scenario("bad-time.json", &file).unwrap_err();
    assert_eq!(
        error,
        "bad-time.json: step 0: a time step's nowMs is not a whole number"
    );
}
