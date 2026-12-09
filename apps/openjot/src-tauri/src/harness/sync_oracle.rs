//! `sync-oracle`: the Rust side of the sync differential (#1419, PR 3; root ADR 0008, layer 5). It reads one
//! request per line on stdin, `{"op": string, "inputs": object}`, and writes one JSON line per request on stdout:
//! the answer of `oracle::answer`. A panic in the core becomes `{"panic": message}`, and a line that is not a
//! request becomes `{"harness": message}`. Every request runs on one worker thread with a 256 MiB stack, inside
//! `catch_unwind`, so a deep input cannot overflow the stack and a panic cannot end the session. Built only with
//! `--features sync-harness`, so the app's builds never compile it. The TypeScript side is
//! `packages/sync-core/scripts/fuzz/differential.ts`.

use std::any::Any;
use std::io::{BufRead, Write};
use std::panic::AssertUnwindSafe;

use moojot_lib::sync::core::jcs::{JsonValue, object};
use moojot_lib::sync::core::oracle::{answer, to_json_line};
use moojot_lib::sync::core::vectors::parse;

/// The worker's stack. A 4 MiB push and a deep nest recurse through the reader and the core.
const WORKER_STACK_BYTES: usize = 256 * 1024 * 1024;

fn main() {
    // A panic is an answer, not a crash: its message goes into the reply, so the default hook stays silent.
    std::panic::set_hook(Box::new(|_| {}));
    let worker = std::thread::Builder::new()
        .name("sync-oracle".to_string())
        .stack_size(WORKER_STACK_BYTES)
        .spawn(serve);
    match worker {
        Ok(handle) => {
            if handle.join().is_err() {
                std::process::exit(2);
            }
        }
        Err(error) => {
            eprintln!("sync-oracle: cannot start the worker thread: {error}");
            std::process::exit(2);
        }
    }
}

/// Answers each request line until stdin ends or stdout closes.
fn serve() {
    let mut stdout = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let reply = reply_to(&line);
        if writeln!(stdout, "{reply}").is_err() || stdout.flush().is_err() {
            break;
        }
    }
}

/// The one reply line for one request line.
fn reply_to(line: &str) -> String {
    let request = match parse(line) {
        Ok(request) => request,
        Err(message) => return harness_reply(&format!("not JSON: {message}")),
    };
    let (Some(JsonValue::Str(op)), Some(inputs)) = (request.get("op"), request.get("inputs"))
    else {
        return harness_reply("a request is {\"op\": string, \"inputs\": object}");
    };
    match std::panic::catch_unwind(AssertUnwindSafe(|| answer(op, inputs))) {
        Ok(value) => to_json_line(&value),
        Err(payload) => to_json_line(&object(vec![(
            "panic",
            JsonValue::Str(panic_message(payload.as_ref())),
        )])),
    }
}

fn harness_reply(message: &str) -> String {
    to_json_line(&object(vec![(
        "harness",
        JsonValue::Str(message.to_string()),
    )]))
}

fn panic_message(payload: &(dyn Any + Send)) -> String {
    if let Some(text) = payload.downcast_ref::<&str>() {
        return (*text).to_string();
    }
    if let Some(text) = payload.downcast_ref::<String>() {
        return text.clone();
    }
    "a panic without a message".to_string()
}
