# AGENTS.md for the desktop app

Read the root [`AGENTS.md`](../../AGENTS.md) first. These rules add to it.

- `supervisor` is pure process control and parsing: it has no Tauri dependency, no wall-clock date reads and no knowledge of windows. Keep it that way; its contract is data in, data out.
- `src-tauri` holds the only clock read in this app (`Local::now().date_naive()` in `main.rs`). Nothing else in the app reads the date. The shell reads the clock and passes an explicit as-of date to `traj` (cli ADR-0029).
- Never give the loopback origin Tauri IPC: `capabilities/default.json` grants only `core:default` to `main`. The navigation guard allows `tauri://localhost`, on Windows `http://tauri.localhost` with no explicit port, and the exact `http://127.0.0.1` loopback origin the ready line named; every other `http` or `https` URL opens in the system browser, including `target=_blank` and `window.open` requests routed through `on_new_window` (which are then denied as windows); every other scheme is blocked.
- Any `traj` run in a test or by hand uses a scratch `TRAJ_HOME` you made first and checked is non-empty, and sets `DO_NOT_TRACK=1`. The real ledger in `~/.traj` belongs to the owner.
- Checks: in `apps/desktop`, run `cargo fmt --all --check`, `cargo clippy -p traj-desktop-supervisor --all-targets -- -D warnings` and `cargo test -p traj-desktop-supervisor`. With a built CLI at `apps/cli/dist/traj`, also run `TRAJ_BIN=$PWD/../cli/dist/traj cargo test -p traj-desktop-supervisor -- --include-ignored`. This machine has no WebKitGTK, so `src-tauri` cannot compile locally: CI builds it in `.github/workflows/desktop.yml`.
- The package has no `check` script on purpose. Rust checks live in `desktop.yml`, not in turbo `check`, so the main CI never needs Rust.
