# The human help lists a core set, and help --all lists every command

Status: accepted. Not yet released.

On 2026-11-30 the owner decided that a first run of `traj --help` overloads a newcomer: twenty commands
are printed before anyone has a ledger. This goes with the Dashboard's one-plan MVP — a person starts
with `init`, an account, a transaction and a plan, not with `inspect` and `projection chance`.

## Decision

The human-readable help lists one short core set. Every other command still runs exactly as before and
is listed by `traj help --all`, which is a real flag of the `help` leaf and appears in `traj schema help`.
A help page carries one line pointing to the full listing: `More commands: traj help --all` at the root,
and `More: traj help <group> --all` on a group that hides a subcommand.

The core set is one list, `CORE_COMMANDS` in `src/help-core.ts`:

```text
init
account, account add, account list, account value, account close
tx, tx add, tx list, tx import, tx void
balance
scenario, scenario list, scenario show, scenario apply
projection, projection run
fi
report, report networth, report pnl
dashboard, backup, restore
telemetry, telemetry status, telemetry off, telemetry on
schema, help, version
```

`telemetry` stays visible on purpose: the usage notice tells people to run it to turn counting off
(cli ADR-0045), and a short help that hid the off switch would strand them.

`fi` and `schema` joined the core set after the 2026-12-11 stranger walk (#1637): `fi` is the headline
promise ("when can I stop working?"), and `schema` is the agent entry point, so both are discoverable
from plain `--help` without knowing the `--all` incantation. The split itself is unchanged.

This changes discoverability only. `--json`, `TRAJ_FORMAT=json`, `traj schema`, every exit code, every
error and every command's behaviour are unchanged: an agent reading JSON sees every command, as does
the Dashboard and the customer Skill. The help of a hidden leaf itself, such as `traj doctor --help`,
still prints its full page. Nothing is removed from the command tree.

The one flag `CORE_HELP_ONLY` in `src/help-core.ts` reverses the decision: set it to false and the
human help lists every command again, with no hint. The tests that pin the short pages
(`help-core.test.ts`, `usage.test.ts`) and the `traj help` example's description
("List the core commands.") change with it. The tests read the same list, so a rename of a core
command fails them rather than silently emptying a page.

A group with no core child (`data`, `baseline`) lists every child, with no hint: a page that lists
nothing strands its reader. `telemetry`'s three subcommands are core, so its off switch is always on
its page.

The docs' release snapshot (`apps/docs/scripts/snapshot-cli.ts`) reads the command list from the JSON
help, which lists every command on every release, so the command reference keeps every command.

## Considered options

- **Disabling the hidden commands.** Rejected: the Dashboard, the agent Skill and current users run
  them. Hiding a command from a page is not the same as taking it away.
- **Marking each leaf with a `core` field.** Rejected for now: the decision belongs in one list that
  is easy to review and easy to reverse, not scattered across twenty command files.

## Verification

The root, group, `--all` and JSON listings are pinned by `src/help-core.test.ts`, alongside a hidden
command that still runs on a scratch `TRAJ_HOME` and the existing help-example test (ADR-0043). The
built `traj` is driven with a scratch home and `DO_NOT_TRACK=1` before the change is called done.
