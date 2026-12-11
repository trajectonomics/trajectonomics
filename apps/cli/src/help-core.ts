/**
 * The commands the human help lists while CORE_HELP_ONLY is on (owner, 2026-11-30; cli ADR 0087).
 * Every other command still runs and `traj help --all` lists it. Set CORE_HELP_ONLY to false to list all.
 */
export const CORE_HELP_ONLY = true
export const CORE_COMMANDS: readonly string[] = [
	"init",
	"account",
	"account add",
	"account list",
	"account value",
	"account close",
	"tx",
	"tx add",
	"tx list",
	"tx import",
	"tx void",
	"balance",
	"scenario",
	"scenario list",
	"scenario show",
	"scenario apply",
	"projection",
	"projection run",
	"fi",
	"report",
	"report networth",
	"report pnl",
	"dashboard",
	"backup",
	"restore",
	"telemetry",
	"telemetry status",
	"telemetry off",
	"telemetry on",
	"schema",
	"help",
	"version",
]
