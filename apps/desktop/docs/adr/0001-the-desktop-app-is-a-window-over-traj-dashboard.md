# 1. The desktop app is a window over `traj dashboard`

Date: 2026-11-30. Status: accepted. Part of trajectonomics#67.

The desktop app opens one Tauri 2 window and points it at a `traj dashboard` child process. The Dashboard pages, the figures on them and the Edits a person makes all come from the running `traj`. There is no second build of `apps/web` inside the app and no second transport for an Edit: the Host, Origin and token guards that protect the Dashboard apply unchanged, because the window is just another browser of the same server. The Shell locates `traj`, chooses the dates and passes `--port 0`, then reads the ready line from stderr and navigates to the URL it names.

The loopback page gets no Tauri IPC. The capability grants `core:default` to the `main` window only, and `capabilities/loading.json` grants that same window's bundled loading page one more command, `retry_start`, with no remote origin, so the remote loopback page cannot call it either; the navigation guard allows `tauri://localhost`, on Windows `http://tauri.localhost` with no explicit port, and the exact `http://127.0.0.1` loopback origin the ready line gave. Every other `http` or `https` URL opens in the system browser, including `target=_blank` and `window.open` requests, which `on_new_window` denies as new windows and sends there instead; every other scheme is blocked. A page the Dashboard serves cannot reach the filesystem, the process or a Tauri command through this window.

The Shell is the caller that reads the clock. cli ADR-0029 still holds for `traj`: its reads take their date from the caller, so the app reads `Local::now().date_naive()` once, in `main.rs`, and passes an explicit `--as-of`. The horizon is the same month and day 30 years later; a 29 February in a non-leap target year becomes 28 February. Nothing in `supervisor` reads a calendar clock.

There is one `traj` per machine. A newer binary migrates the ledger in place and an older one then refuses it (cli ADR-0050), so bundling a second `traj` beside the one a person already installed would create two version authorities for one ledger. This spike uses the `traj` the person has, found through `TRAJ_DESKTOP_TRAJ`, `PATH` and `~/.local/bin/traj`. v1 will bundle `traj` and become the version authority.

Desktop first, with every task doable without an agent (owner, 2026-11-30, #67). Each new task becomes one new Edit in `apps/web`, recorded in its own later ADR; the desktop app does not invent a parallel set of tasks.

Rust checks run in `.github/workflows/desktop.yml`, not in turbo `check`. The package has no `check` script on purpose, so the main CI and the merge queue never need Rust or WebKitGTK. The pure `supervisor` crate builds and tests on any developer machine; only `src-tauri` needs the desktop libraries.

Linux first, then Windows, then macOS. Signing is undecided, so CI publishes an unsigned `.deb`.

## Considered options

- **A Tauri app bundling `apps/web`'s `dist/` with Tauri commands calling `traj`.** Rejected: it makes a second build target for the Dashboard and a second transport for every Edit. Each Edit would need a Tauri command beside its CLI contract, and the two would drift.
- **Electron.** Rejected: a much larger runtime for the same window, and Rust is already in the repository through OpenJot, so the toolchain and the release profile are shared.

## Consequences

A person must have a compatible `traj` installed before the app can open the Dashboard; with none, the loading page says where to get it. A `traj` that has web ADR 0050 serves the Dashboard with no ledger, and the page creates it on a person's click; an older `traj` exits with `ledger_missing`, which the app still reports with the `traj init` hint.

`--horizon-from household` is newer than the first `traj` a person may have: 0.8.0 answers `unknown_flag` and exits with code 2. When that exact refusal comes before the ready line, the Shell starts `traj` once more without the flag and logs it, so the Dashboard still opens with the thirty-year horizon. Every other early exit keeps its own message.

The process is a child of the app in its own process group. Quit, window close, every smoke exit path, and SIGTERM, SIGINT or SIGHUP to the app all stop `traj` through the one shared `shutdown`: it signals the whole group, so an npm launcher's child dies too. Only SIGKILL of the app or a crash can leave `traj` serving on a loopback port; the next launch picks a new one.

Smoke mode is the only automated proof that the built window loads the Dashboard's page from `traj`: it waits for a `<heading> · OpenRetire` title on the loopback origin. The static shell already carries `Dashboard · OpenRetire`, so it does not prove the figures rendered; that check is later work. It reports `inconclusive` on a machine without WebKitGTK, and CI runs it under `xvfb-run`.
