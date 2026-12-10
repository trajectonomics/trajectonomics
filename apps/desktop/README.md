# OpenRetire Desktop

A Tauri 2 desktop app that opens one window over `openretire dashboard`. The Dashboard pages, figures and Edits are the ones `openretire` already serves: this app ships no second copy of `apps/web`, and no Tauri commands wrap `openretire` reads. It finds the `openretire` command on the person's machine, starts it on a free loopback port, and points the window at the URL the child prints when it is ready. Closing the window stops the child.

Linux, Windows and macOS builds exist (trajectonomics#67). None is code-signed (see Signing below): Windows SmartScreen and macOS Gatekeeper warn on first launch.

## How it works

1. Find `openretire`, then the `traj` alias: `TRAJ_DESKTOP_TRAJ` if set, then each directory of `PATH`, then beside the running executable (the bundled sidecar), then `~/.local/bin`.
2. Read today's date and pass `openretire dashboard --as-of <today> --horizon <today+30y> --horizon-from household --port 0`, so a plan with a household ends at the later of that horizon and the holder's or partner's life end.
3. Read the ready line from the child's stderr and navigate the window to its loopback URL.
4. On exit, send SIGTERM to the whole process group, then SIGKILL if it does not stop within five seconds. Quit, window close, every smoke exit path, and SIGTERM, SIGINT or SIGHUP to the app all take that path; killing the group also stops a launcher's own child.

The loading page has no Tauri IPC, and the app grants the loopback origin none. Navigation allows `tauri://localhost`, on Windows `http://tauri.localhost` with no explicit port, and the exact loopback origin the ready line named; every other `http` or `https` URL opens in the system browser, including `target=_blank` and `window.open` requests (denied as new windows), and every other scheme is blocked.

## Development

Rust is needed to build the app. The pure logic lives in `supervisor`, which builds without any desktop system libraries:

```sh
export PATH="$HOME/.cargo/bin:$PATH"
cargo fmt --all --check
cargo clippy -p traj-desktop-supervisor --all-targets -- -D warnings
cargo test -p traj-desktop-supervisor
```

Build the CLI, then run the tests that drive a real `openretire` against a scratch ledger:

```sh
bunx turbo run build --filter=@trajectonomics/cli --concurrency=2
TRAJ_BIN="$PWD/../cli/dist/traj" cargo test -p traj-desktop-supervisor -- --include-ignored
```

Prepare the bundled `traj` sidecar before `tauri dev` or `tauri build`. A build without it fails, because `tauri.conf.json` lists it under `bundle.externalBin`. Build the CLI first, then copy its binary in under the host triple (from `rustc -vV`) and make it executable. On Windows the CLI build writes `../cli/dist/traj.exe` (Bun appends the extension) and the sidecar file takes a `.exe` suffix as well; no `chmod` is needed there:

```sh
bunx turbo run build --filter=@trajectonomics/cli --concurrency=2
mkdir -p src-tauri/binaries && cp ../cli/dist/traj src-tauri/binaries/traj-x86_64-unknown-linux-gnu
chmod +x src-tauri/binaries/traj-x86_64-unknown-linux-gnu
```

```sh
# Windows (Git Bash), from apps/desktop:
mkdir -p src-tauri/binaries && cp ../cli/dist/traj.exe src-tauri/binaries/traj-x86_64-pc-windows-msvc.exe
```

Replace `x86_64-unknown-linux-gnu` with your host triple (`rustc -vV` prints it as `host:`): `x86_64-unknown-linux-gnu`, `x86_64-pc-windows-msvc`, `aarch64-apple-darwin` or `x86_64-apple-darwin`. The prepared binaries are git-ignored. The same Windows spelling applies to `TRAJ_BIN` in the test command above: `../cli/dist/traj.exe`.

Build a bundle with the bundles for your platform:

```sh
bunx tauri build --bundles deb,appimage # Linux
bunx tauri build --bundles nsis,msi    # Windows
bunx tauri build --bundles dmg         # macOS
```

For the whole app, run the Tauri dev server:

```sh
bun install
bunx tauri dev
```

The icons are committed. Regenerate them only when the brand mark changes:

```sh
bunx tauri icon ../../packages/brand/brands/trajectonomics/assets/svg/app-tile-on-light.svg --output src-tauri/icons
rm -rf src-tauri/icons/android src-tauri/icons/ios
```

Put a ledger in a scratch directory first (`TRAJ_HOME=<scratch dir> DO_NOT_TRACK=1 openretire init`), and pass `TRAJ_DESKTOP_TRAJ` if neither name is on `PATH`. Never point a development build at the owner's `~/.traj`.

Set `TRAJ_DESKTOP_SMOKE=1` to have the app print `smoke: loaded <url> (<title>)` once the window, on the loopback origin, shows a title of the form `<heading> · OpenRetire`, then stop `openretire` and exit 0. That proves `openretire` started and the window loaded the Dashboard's page from it; it does not prove the page's scripts rendered the figures, because the static shell already carries `Dashboard · OpenRetire`. A check that the figures render is later work. On a start error it prints `smoke: failed <message>` and exits 2; after 90 seconds without either it exits 1. CI uses this to prove the built app works with no person at the keyboard.

## Linux prerequisites

Building needs the WebKitGTK and app-indicator development libraries:

```sh
sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev xvfb
```

`xvfb-run` supplies a display for the smoke test on a headless runner.

## Signing

Builds are unsigned: no signing certificates exist yet, so CI publishes unsigned `.deb`, AppImage, NSIS/MSI and DMG bundles. macOS builds carry an ad-hoc signature (`bundle.macOS.signingIdentity: "-"` in `tauri.conf.json`) so they launch on Apple Silicon at all; that is not notarization. Expect a Windows SmartScreen prompt ("Windows protected your PC") and a macOS Gatekeeper warning on first launch, and tell users so on the landing page.
