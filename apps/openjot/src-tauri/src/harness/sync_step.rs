//! `sync-step`: the stdio harness for the sync engine (OpenJot ADR 0024, decision 9; root ADR 0008,
//! decision 2). It reads one JSON object from stdin, `{state, keyring, input, env: {nowMs, random}}`,
//! runs one `step`, and writes `{state, keyring, outputs}` to stdout as one line. The logic is in
//! `engine::harness::run_step_json`, which the tests drive in-process. Built only with
//! `--features sync-harness`, so the app's builds never compile it.

use std::io::Read;

use moojot_lib::sync::engine::harness::run_step_json;

fn main() {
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
