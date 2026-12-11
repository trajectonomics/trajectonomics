# OpenRetire Desktop

A Tauri 2 desktop app that opens one window over `openretire dashboard`. The Dashboard pages, figures and Edits are the ones `openretire` already serves: this app ships no second copy of `apps/web`, and no Tauri commands wrap `openretire` reads. It finds the `openretire` command on the person's machine, starts it on a free loopback port, and points the window at the URL the child prints when it is ready. Closing the window stops the child.

Linux, Windows and macOS builds exist (trajectonomics#67). None is code-signed (see Signing below): Windows SmartScreen and macOS Gatekeeper warn on first launch.

## How it works

1. Find `openretire`, then the `traj` alias: `TRAJ_DESKTOP_TRAJ` if set, then beside the running executable (the bundled sidecar), then each directory of `PATH`, then `~/.local/bin`. The bundled sidecar outranks `PATH`: a packaged app runs its bundled engine, and a stale install on `PATH` must not shadow it.
2. Read today's date and pass `openretire dashboard --as-of <today> --horizon <today+30y> --horizon-from household --port 0`, so a plan with a household ends at the later of that horizon and the holder's or partner's life end.
3. Read the ready line from the child's stderr and navigate the window to its loopback URL.
4. On exit, send SIGTERM to the whole process group, then SIGKILL if it does not stop within five seconds. Quit, window close, every smoke exit path, and SIGTERM, SIGINT or SIGHUP to the app all take that path; killing the group also stops a launcher's own child.

The loading page may call one Tauri command, `retry_start`, granted by `capabilities/loading.json` to the `main` window with no remote origin, so only its bundled local page can retry a failed start; the app grants the loopback origin no IPC at all. A failed start shows one sentence saying what to do next, a link to the install docs where installing or updating is the step, the raw failure behind Details, and a Try again button. Navigation allows `tauri://localhost`, on Windows `http://tauri.localhost` with no explicit port, and the exact loopback origin the ready line named; every other `http` or `https` URL opens in the system browser, including `target=_blank` and `window.open` requests (denied as new windows), and every other scheme is blocked.

## Development

### Prerequisites

- Rust: `export PATH="$HOME/.cargo/bin:$PATH"` puts `cargo` and `rustc` on `PATH`.
- Bun, for `bun install` and `bunx tauri`.
- On Linux only, the WebKitGTK and app-indicator development libraries (the pure `supervisor` package builds without them):

  ```sh
  sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev xvfb
  ```

  `xvfb-run` supplies a display for the smoke test on a headless runner.

### Build and run

From `apps/desktop`, one block builds the CLI, prepares the bundled sidecar it needs (`tauri.conf.json` lists it under `bundle.externalBin`, so a build without it fails), and starts the dev app:

```sh
export PATH="$HOME/.cargo/bin:$PATH"
bun install
bunx turbo run build --filter=@trajectonomics/cli --concurrency=2
TRIPLE="$(rustc -vV | sed -n 's/^host: //p')"
mkdir -p src-tauri/binaries
cp "../cli/dist/traj" "src-tauri/binaries/traj-${TRIPLE}"
chmod +x "src-tauri/binaries/traj-${TRIPLE}"
bunx tauri dev
```

| OS | Sidecar source | Sidecar file | Notes |
| -- | -- | -- | -- |
| Linux | `../cli/dist/traj` | `src-tauri/binaries/traj-${TRIPLE}` | `chmod +x` as in the block above. |
| macOS | `../cli/dist/traj` | `src-tauri/binaries/traj-${TRIPLE}` | `${TRIPLE}` is `aarch64-apple-darwin` or `x86_64-apple-darwin`, as `rustc -vV` prints it. |
| Windows (Git Bash) | `../cli/dist/traj.exe` | `src-tauri/binaries/traj-${TRIPLE}.exe` | Bun appends `.exe` to the CLI build; no `chmod` is needed. |

The prepared binaries are git-ignored. Export notes: point `TRAJ_BIN` at the same CLI binary (`../cli/dist/traj.exe` on Windows) for the supervisor tests below, and `TRAJ_DESKTOP_TRAJ` at a binary if neither name is on `PATH`. Never point a development build at the owner's `~/.traj`: put a ledger in a scratch directory first (`TRAJ_HOME=<scratch dir> DO_NOT_TRACK=1 openretire init`).

### Checks and bundles

The pure logic in `supervisor` checks without any desktop system libraries. With the CLI built above, the second test run also drives a real `openretire` against a scratch ledger:

```sh
cargo fmt --all --check
cargo clippy -p traj-desktop-supervisor --all-targets -- -D warnings
cargo test -p traj-desktop-supervisor
TRAJ_BIN="$PWD/../cli/dist/traj" cargo test -p traj-desktop-supervisor -- --include-ignored
```

Build a bundle for your platform with `bunx tauri build --bundles deb,appimage` on Linux, `--bundles nsis,msi` on Windows, or `--bundles dmg` on macOS.

The icons are committed. Regenerate them only when the brand mark changes:

```sh
bunx tauri icon ../../packages/brand/brands/trajectonomics/assets/svg/app-tile-on-light.svg --output src-tauri/icons
rm -rf src-tauri/icons/android src-tauri/icons/ios
```

Set `TRAJ_DESKTOP_SMOKE=1` to have the app print `smoke: loaded <url> (<title>)` once the window, on the loopback origin, shows a title of the form `<heading> · OpenRetire`, then stop `openretire` and exit 0. That proves `openretire` started and the window loaded the Dashboard's page from it; it does not prove the page's scripts rendered the figures, because the static shell already carries `Dashboard · OpenRetire`. A check that the figures render is later work. On a start error it prints `smoke: failed <message>` and exits 2; after 90 seconds without either it exits 1. CI uses this to prove the built app works with no person at the keyboard.

## Signing

Builds are unsigned: no signing certificates exist yet, so CI publishes unsigned `.deb`, AppImage, NSIS/MSI and DMG bundles. macOS builds carry an ad-hoc signature (`bundle.macOS.signingIdentity: "-"` in `tauri.conf.json`) so they launch on Apple Silicon at all; that is not notarization. Expect a Windows SmartScreen prompt ("Windows protected your PC") and a macOS Gatekeeper warning on first launch, and tell users so on the landing page.
