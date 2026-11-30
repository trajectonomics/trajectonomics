# trajectonomics desktop

The words this app uses. For the language of the ledger and the projection, read `apps/cli/GLOSSARY.md`.

## Language

**Shell**:
This app. It is the caller: it reads the clock once, decides the as-of date and the horizon, starts `traj`, and owns the window. It holds no ledger and computes no figures.
_Avoid_: host, wrapper, frontend

**traj**:
The command line that owns the ledger and serves the Dashboard. One `traj` per machine: a newer binary migrates the ledger and an older one then refuses it (cli ADR-0050). This spike uses the `traj` the person already has; v1 will bundle one and become the version authority.
_Avoid_: engine, backend, daemon

**Ready line**:
The one line `traj dashboard` writes to stderr when its server is listening: `The Dashboard is on http://127.0.0.1:<port>/ . Press Ctrl-C to stop.` The Shell accepts it only in that exact form, and uses the port it names.
_Avoid_: startup log, status line

**Loopback URL**:
The address on the ready line: a plain `http` URL on `127.0.0.1` with a port chosen by the OS. It is the only web origin outside the app that the window may load, and it gets no Tauri IPC.
_Avoid_: localhost URL, remote URL

**Smoke mode**:
An unattended run with `TRAJ_DESKTOP_SMOKE=1`. It reports a loaded Dashboard or a start error on stdout or stderr and exits with a distinct code, so CI can prove the built app works without a person.
_Avoid_: test mode, dry run
