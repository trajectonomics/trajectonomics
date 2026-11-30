import { assumedBlock, assumedShownBody } from "../assumed/block"
import type { LifeEnd } from "./life-ends"

/** One line per person the human form prints after `scenario show`'s body (cli ADR-0048 amendment). */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The life ends a shown result states under `household.lifeEnds`, or none when it has no household. */
function lifeEndsOf(data: Record<string, unknown>): LifeEnd[] {
	const scenario = data["scenario"]
	if (!isRecord(scenario)) return []
	const household = scenario["household"]
	if (!isRecord(household)) return []
	const found = household["lifeEnds"]
	return Array.isArray(found) ? (found as LifeEnd[]) : []
}

/** The words for one person's life end. */
function lineOf(entry: LifeEnd): string {
	return entry.on === null
		? `${entry.person}: life end falls outside 0001-9998`
		: `${entry.person}: plan to ${entry.on}`
}

/** The body the human form prints: `assumed` and the life ends are blocks instead. */
export function shownBody(data: Record<string, unknown>): Record<string, unknown> {
	const body = assumedShownBody(data)
	const scenario = body["scenario"]
	if (!isRecord(scenario)) return body
	const household = scenario["household"]
	if (!isRecord(household)) return body
	const { lifeEnds: _lifeEnds, ...rest } = household
	return { ...body, scenario: { ...scenario, household: rest } }
}

/** The blocks the human form prints, in order: each person's life end, then what the plan assumes. */
export function shownBlocks(data: Record<string, unknown>): string[] {
	const ends = lifeEndsOf(data)
	const lifeEnds = ends.length === 0 ? [] : [ends.map(lineOf).join("\n")]
	return [...lifeEnds, ...assumedBlock(data)]
}
