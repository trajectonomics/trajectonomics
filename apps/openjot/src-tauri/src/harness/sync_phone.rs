//! `sync-phone`: a headless OpenJot phone (`docs/sync-adapter.md`, "The headless phone (`sync-phone`)"). One process runs one
//! command against one phone directory: `sync-phone <dir> <command>`, with one JSON object on stdin and one JSON line on stdout.
//! The logic is in `sync::adapter::phone::run`, which the tests drive in-process. Built only with `--features sync-harness`,
//! so the app's builds never compile it.

use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::Path;

use moojot_lib::sync::adapter::phone::{self, Outcome};
use moojot_lib::sync::adapter::relay::HttpRelay;

fn main() {
    let arguments: Vec<OsString> = std::env::args_os().skip(1).collect();
    let outcome = match arguments.as_slice() {
        [dir, command] => match command.to_str() {
            Some(command) => {
                let mut stdin = String::new();
                match std::io::stdin().read_to_string(&mut stdin) {
                    Ok(_) => phone::run(Path::new(dir), command, &stdin, HttpRelay::new),
                    Err(_) => phone::usage("stdin cannot be read as text"),
                }
            }
            None => phone::usage("the command is not text"),
        },
        _ => phone::usage("usage: sync-phone <dir> <command>, with one JSON object on stdin"),
    };
    write_and_exit(outcome);
}

fn write_and_exit(outcome: Outcome) -> ! {
    let _ = std::io::stdout().write_all(outcome.stdout.as_bytes());
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().write_all(outcome.stderr.as_bytes());
    std::process::exit(outcome.exit);
}
