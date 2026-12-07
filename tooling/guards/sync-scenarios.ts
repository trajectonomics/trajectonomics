import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

/** A row of ADR 0007's attacker table: its first cell is the threat id, with optional spaces and bold. */
const THREAT_ROW = /^\s*\|\s*(?:\*\*)?\s*(T\d+)\s*(?:\*\*)?\s*\|/

export const THREAT_ADR = "docs/adr/0007-sync-threat-model.md"
export const SCENARIO_DIRECTORY = "packages/sync-core/vectors/scenarios"

/** A scenario file's threat, with the file's path from the repository root. */
export interface ScenarioFile {
	readonly file: string
	readonly threat: string
}

/** A threat with no scenario, and the reason it has none. */
export interface Untested {
	readonly threat: string
	readonly reason: string
}

/** The threat ids of ADR 0007's attacker table, in table order. */
export function threatIds(adrText: string): string[] {
	return adrText.split("\n").flatMap((line) => THREAT_ROW.exec(line)?.slice(1) ?? [])
}

/** Every threat ADR 0007 lists must have a scenario or a stated reason, and nothing else may name one. */
export function coverageProblems(
	ids: readonly string[],
	scenarios: readonly ScenarioFile[],
	untested: readonly Untested[],
): string[] {
	const known = new Set(ids)
	return [
		...(ids.length === 0 ? ["ADR 0007 has no attacker rows"] : []),
		...scenarios
			.filter((scenario) => !known.has(scenario.threat))
			.map((scenario) => `${scenario.file} names ${scenario.threat}, which ADR 0007 does not list`),
		...untested.flatMap((entry) => untestedProblems(entry, known)),
		...ids.flatMap((id) => rowProblems(id, scenarios, untested)),
	]
}

/** An untested line must name a row of ADR 0007 and give a reason in words. */
function untestedProblems(entry: Untested, known: ReadonlySet<string>): string[] {
	const problems: string[] = []
	if (!known.has(entry.threat)) {
		problems.push(`untested.json names ${entry.threat}, which ADR 0007 does not list`)
	}
	if (typeof entry.reason !== "string" || entry.reason.trim() === "") {
		problems.push(`untested.json gives ${entry.threat} no reason`)
	}
	return problems
}

/** A row is either covered by a scenario or explained in untested.json: one, never both or neither. */
function rowProblems(
	id: string,
	scenarios: readonly ScenarioFile[],
	untested: readonly Untested[],
): string[] {
	const covered = scenarios.some((scenario) => scenario.threat === id)
	const explained = untested.some((entry) => entry.threat === id)
	if (covered && explained) return [`${id} has a scenario and an untested line; keep one`]
	if (covered || explained) return []
	return [`${id} has no scenario in ${SCENARIO_DIRECTORY}/ and no line in untested.json`]
}

/** The coverage problems of a repository checkout: ADR 0007 against the scenario folder. */
export function repositoryProblems(root: string): string[] {
	const ids = threatIds(readFileSync(join(root, THREAT_ADR), "utf8"))
	const names = readdirSync(join(root, SCENARIO_DIRECTORY)).filter(
		(name) => name.endsWith(".json") && name !== "untested.json",
	)
	const scenarios = names.map((name) => ({
		file: `${SCENARIO_DIRECTORY}/${name}`,
		threat: String(read(join(root, SCENARIO_DIRECTORY, name))["threat"]),
	}))
	const untested = read(join(root, SCENARIO_DIRECTORY, "untested.json"))["untested"] as Untested[]
	return coverageProblems(ids, scenarios, untested)
}

function read(path: string): Record<string, unknown> {
	return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>
}
