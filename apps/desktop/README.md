# Trajectonomics Desktop

A Tauri 2 desktop app that opens one window over `traj dashboard`. The Dashboard pages, figures and Edits are the ones `traj` already serves: this app ships no second copy of `apps/web`, and no Tauri commands wrap `traj` reads. It finds the `traj` on the person's machine, starts it on a free loopback port, and points the window at the URL the child prints when it is ready. Closing the window stops the child.

This is a Linux-only spike (trajectonomics#67). Windows and macOS come later.

## How it works

1. Find `traj`: `TRAJ_DESKTOP_TRAJ` if set, then each directory of `PATH`, then `~/.local/bin/traj`.
2. Read today's date and pass `traj dashboard --as-of <today> --horizon <today+30y> --port 0`.
3. Read the ready line from the child's stderr and navigate the window to its loopback URL.
4. On exit, send SIGTERM to the child, then SIGKILL if it does not stop within five seconds.

The loading page has no Tauri IPC, and the app grants the loopback origin none. Navigation is limited to the app's own origin and that one loopback URL; any other web link opens in the system browser.

## Development

Rust is needed to build the app. The pure logic lives in `supervisor`, which builds without any desktop system libraries:

```sh
export PATH="$HOME/.cargo/bin:$PATH"
cargo fmt --all --check
cargo clippy -p traj-desktop-supervisor --all-targets -- -D warnings
cargo test -p traj-desktop-supervisor
```

Build the CLI, then run the tests that drive a real `traj` against a scratch ledger:

```sh
bunx turbo run build --filter=@trajectonomics/cli --concurrency=2
TRAJ_BIN="$PWD/../cli/dist/traj" cargo test -p traj-desktop-supervisor -- --include-ignored
```

For the whole app, generate icons once and run the Tauri dev server:

```sh
bun install
bunx tauri icon ../../packages/brand/brands/trajectonomics/assets/svg/app-tile-on-light.svg
bunx tauri dev
```

Put a ledger in a scratch directory first (`TRAJ_HOME=<scratch dir> DO_NOT_TRACK=1 traj init`), and pass `TRAJ_DESKTOP_TRAJ` if `traj` is not on `PATH`. Never point a development build at the owner's `~/.traj`.

Set `TRAJ_DESKTOP_SMOKE=1` to have the app print `smoke: loaded <url>` when the Dashboard finishes loading, then stop the child and exit 0. On a start error it prints `smoke: failed <message>` and exits 2; after 90 seconds without either it exits 1. CI uses this to prove the built app works with no person at the keyboard.

## Linux prerequisites

Building needs the WebKitGTK and app-indicator development libraries:

```sh
sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev xvfb
```

`xvfb-run` supplies a display for the smoke test on a headless runner. Signed packages are not decided yet; CI publishes an unsigned `.deb`.
