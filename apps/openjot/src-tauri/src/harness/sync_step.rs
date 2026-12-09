//! `sync-step`: the stdio harness for the sync engine (OpenJot ADR 0024, decision 9; root ADR 0008,
//! decision 2). With no argument it reads one JSON request from stdin, `{state, keyring, input, env: {nowMs,
//! random}}`, runs one `step`, and writes `{state, keyring, outputs}` to stdout as one line. With `--lines` it
//! serves a session: one request per line on stdin and one reply per line on stdout, flushed after each, until
//! stdin ends. The logic is in `engine::harness`, which the tests drive in-process. Built only with
//! `--features sync-harness`, so the app's builds never compile it.

use std::io::Read;

use moojot_lib::sync::engine::harness::{run_lines, run_step_json};

fn main() {
    let mut arguments = std::env::args().skip(1);
    match (arguments.next().as_deref(), arguments.next()) {
        (None, _) => one_step(),
        (Some("--lines"), None) => serve_lines(),
        _ => {
            eprintln!("sync-step: the only argument it takes is --lines");
            std::process::exit(2);
        }
    }
}

/// Reads one request from stdin and writes its one reply.
fn one_step() {
    let mut text = String::new();
    if let Err(error) = std::io::stdin().read_to_string(&mut text) {
        eprintln!("sync-step: cannot read stdin: {error}");
        std::process::exit(2);
    }
    match run_step_json(&text) {
        Ok(line) => println!("{line}"),
        Err(message) => {
            eprintln!("sync-step: {message}");
            std::process::exit(1);
        }
    }
}

/// Serves a session until stdin ends. A malformed request gets an `{error}` reply and the session goes on, so only
/// a failure to read or write the streams exits the process.
fn serve_lines() {
    if let Err(error) = run_lines(std::io::stdin().lock(), std::io::stdout().lock()) {
        eprintln!("sync-step: {error}");
        std::process::exit(2);
    }
}
