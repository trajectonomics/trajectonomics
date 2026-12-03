# The CLI answers to openretire and keeps traj

Status: accepted. Not yet released.

**Trajectonomics** is the organisation. The product it has been building under that name — the
command line, the Dashboard it serves, the desktop app and the demo — is **OpenRetire** (owner,
2026-12-03, #1171). A person who reads the Site, the docs or a prompt should meet the product's
name, not the organisation's. The command line is where that starts: every string that tells a
person or an agent what to type now says `openretire`.

`traj` is not retired. G1 counts people who run `traj`, every install script, skill, script and
habit already uses it, and a rename that breaks them spends the trust the alias is meant to keep.
So the command has two names, permanently, and the old one is not a deprecated path: it prints the
same bytes, takes the same flags and exits with the same codes.

## Decision

- **One program name, in one place.** `apps/cli/src/program-name.ts` exports `PROGRAM_NAME =
  "openretire"` and `LEGACY_PROGRAM_NAME = "traj"`. The root command tree is named `openretire`, and
  every user-facing string in `apps/cli/src` that names the program is built from `PROGRAM_NAME`.
  Comments may say `traj` when they name the engine; the product-as-app is OpenRetire.
- **Both bins ship.** `package.json` maps `openretire` to `bin/openretire.js` and `traj` to
  `bin/traj.js`. `bin/openretire.js` is the launcher; `bin/traj.js` is a re-export of it.
  Both run the same code, with the same output and exit codes, and neither prints a deprecation
  notice. `--version` and `schema --json` are byte-identical under the two names, which a test in
  `compiled.test.ts` pins against one built artifact.
- **The installers install the new name and keep the old one as a link.** `install.sh` writes
  `~/.local/bin/openretire` and replaces an older regular `traj` file with a symlink to it;
  `install.ps1` writes `openretire.exe` and a `traj.exe` copy. Release asset names do not change, so
  `traj-linux-x64` and its checksum still name the same bytes.
- **The desktop app and the Dashboard are OpenRetire.** `productName` and the window title are
  `OpenRetire`, the Dashboard title is `Dashboard · OpenRetire`, and the UI's command hints say
  `openretire`. The desktop app uses `TRAJ_DESKTOP_TRAJ` when it is set, and otherwise finds
  `openretire` first and falls back to `traj` on `PATH` and in `~/.local/bin`, so a machine with
  either name opens.
- **The stable names stay.** `~/.traj`, `TRAJ_HOME`, `traj.db`, every `TRAJ_*` variable, the
  telemetry event `traj_command_run`, `telemetry.json`, the config directory, the npm names
  `@trajectonomics/cli` and `@trajectonomics/skills`, the release tags `cli-v*`, the asset names,
  the GitHub URLs and the leaf command and JSON field names are unchanged. The rename is the
  program a person types, not the data or the release machinery.
- **npm needs the package flag now.** Two bins break a bare `npx @trajectonomics/cli` and
  `bunx @trajectonomics/cli`: npm reports `could not determine executable to run`. The docs must
  say `npx -p @trajectonomics/cli openretire` (and the bunx form with `-p`), which
  `binaries.yml` runs. The docs pages themselves are a later phase (#1171); this ADR records the
  command they must use.

## Considered options

**Keeping one bin named `traj` and printing a hint to rename** was rejected. A hint on every run is
a deprecation notice, and the brief says there is none; a person who follows it must edit scripts
that already work.

**Renaming the data directory, `TRAJ_HOME` or the telemetry event** was rejected. Those are the
contract with existing installs and with the measurement G1 depends on; changing them would strand
a ledger and break the count in the same release.

**Renaming the npm package now** was rejected as a later phase: a new package needs trusted
publishing set up on npmjs.com (owner), and the two-bin package already lets a person type
`openretire` through `npx -p`.

**A wrapper script named `openretire` that shells out to `traj`** was rejected. It adds a process
and a second failure mode to every call; the re-export keeps one launcher.

## Consequences

Every existing `traj` command, skill, installer and release asset keeps working, and a new person
meets `openretire` in help, errors, hints and the Dashboard. The help examples and golden fixtures
print `openretire`, so a test that pins `traj` in prose has been updated deliberately. A bare
`npx @trajectonomics/cli` no longer runs, and the docs, the Site's install prompt and the skills
still to be renamed are the follow-up phases of #1171. The desktop app and the Dashboard are
OpenRetire; the organisation's Site and the repository keep the Trajectonomics name.
