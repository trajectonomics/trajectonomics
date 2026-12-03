import type { Group, Leaf, Node } from "./command"
import { usageLines } from "./document-usage"
import { exitUsage } from "./exit-usage"
import { CORE_COMMANDS, CORE_HELP_ONLY } from "./help-core"
import { PROGRAM_NAME } from "./program-name"
import type { Format } from "./render"
import { sortedByName } from "./tree"
import { flagLabel, flagNote, table } from "./usage-labels"

/** How a help page is rendered: JSON and `help --all` always list everything (cli ADR 0087). */
export type UsageOptions = {
	format: Format
	all: boolean
}

const DEFAULT_USAGE_OPTIONS: UsageOptions = { format: "human", all: false }

/** The child names of one help page the short help keeps: the root's entries, or a group's own. */
function coreChildNames(path: readonly string[]): Set<string> {
	const prefix = path.length === 0 ? "" : `${path.join(" ")} `
	return new Set(
		CORE_COMMANDS.filter((entry) => {
			if (!entry.startsWith(prefix)) return false
			const child = entry.slice(prefix.length)
			return child.length > 0 && !child.includes(" ")
		}).map((entry) => entry.slice(prefix.length)),
	)
}

function moreCommandsHint(path: readonly string[]): string {
	return path.length === 0
		? `More commands: ${PROGRAM_NAME} help --all`
		: `More: ${PROGRAM_NAME} help ${path.join(" ")} --all`
}

const GLOBAL_OPTIONS: readonly (readonly [string, string])[] = [
	["--json", "Print JSON; errors become a JSON envelope on stderr"],
	["-h, --help", "Show usage"],
	["-v, --version", "Print the version"],
]

const ENVIRONMENT: readonly (readonly [string, string])[] = [
	["TRAJ_FORMAT", "human (default) or json; --json takes precedence"],
	["TRAJ_HOME", "Data directory (default ~/.traj)"],
	["TRAJ_DEBUG", "Set to 1 to print diagnostics for unexpected errors"],
	[
		"TRAJ_TELEMETRY",
		`0, off or false stops the anonymous usage count (see ${PROGRAM_NAME} telemetry)`,
	],
	["DO_NOT_TRACK", "Any value but empty, 0 or false stops the anonymous usage count"],
]

function groupUsage(group: Group, path: readonly string[], options: UsageOptions): string {
	const rows = sortedByName(group.children).map((child) => [child.name, child.summary] as const)
	const short = CORE_HELP_ONLY && options.format === "human" && !options.all
	const allowed = coreChildNames(path)
	const kept = rows.filter(([name]) => allowed.has(name))
	// A group with no core child shows all of them: a page that lists nothing strands the reader
	// (`traj telemetry`, whose off switch the usage notice points to).
	const shown = short && kept.length > 0 ? kept : rows
	const isRoot = path.length === 0
	return [
		`Usage: ${PROGRAM_NAME} ${[...path, "<command>"].join(" ")} [options]`,
		...(isRoot
			? ["", `First run? ${PROGRAM_NAME} init creates your ledger.`]
			: ["", group.summary, ...(group.note === undefined ? [] : ["", group.note])]),
		"",
		"Commands:",
		...table(shown),
		...(shown.length === rows.length ? [] : ["", moreCommandsHint(path)]),
		...(isRoot
			? [
					...exitUsage(),
					"",
					"Options:",
					...table(GLOBAL_OPTIONS),
					"",
					"Environment:",
					...table(ENVIRONMENT),
				]
			: []),
	].join("\n")
}

function leafUsage(leaf: Leaf, path: readonly string[]): string {
	const own = leaf.flags.map((spec) => [flagLabel(spec), flagNote(spec)] as const)
	const examples = leaf.examples.map((example) => [example.command, example.description] as const)
	const usage = usageLines(leaf, path)
	return [
		...usage,
		"",
		leaf.summary,
		...(leaf.description === undefined ? [] : ["", leaf.description]),
		...(leaf.note === undefined ? [] : ["", leaf.note]),
		...(own.length > 0 ? ["", "Options:", ...table(own)] : []),
		"",
		"Global options:",
		...table(GLOBAL_OPTIONS),
		...(examples.length > 0 ? ["", "Examples:", ...table(examples)] : []),
	].join("\n")
}

/** The usage text of a node, built from its schemas so it cannot drift from what is accepted. */
export function usageOf(
	node: Node,
	path: readonly string[],
	options: UsageOptions = DEFAULT_USAGE_OPTIONS,
): string {
	return node.kind === "group" ? groupUsage(node, path, options) : leafUsage(node, path)
}
