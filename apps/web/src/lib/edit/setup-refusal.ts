/**
 * What a refused `save-setup` shows: the CLI's words, and the page row its `path` names, mapped through the built
 * document's flow order and the built household's people, owners, anchors and pot (design E), and a tax flag's own
 * field (design H §4). The rows carry the ids the answers gave out, so a refusal stays on its row across saves. Pure.
 */
import type { ErrorBody, HouseholdDocument } from "../contract"
import { refusalWords } from "../view/start/refusal"
import { refusedPersons } from "./refused-persons"
import { taxFieldOf } from "./setup-tax-refusal"

/** The row a setup refusal names: an income's or cost's id, a person's id, an Account's id, or the stop row. */
export type SetupRow = string

/** The row the stop age's select is. */
export const STOP_ROW = "stop"

/** One setup refusal as the page shows it. */
export interface SetupRefusal {
	readonly row: SetupRow | null
	/** The row's field a CLI path names, when it names one. */
	readonly field?: "name" | "value" | null
	/** The people a tax flag's refusal names, so its value lands on their card. */
	readonly persons?: readonly string[]
	readonly message: string
	readonly hint: string | null
	readonly fromCli: boolean
}

/** What the save built, in the order each write states it: the plan's Flows by index, and the household. */
export interface SetupWritten {
	readonly plan: { readonly flows: readonly { readonly id: string }[] }
	readonly household: HouseholdDocument
}

const PREFIX = "^(?:document\\.)?"
/** The plan reports the stop-work Milestone by index, and the household's anchor names it by id. */
const MILESTONES = /^(?:document\.)?milestones(?:\.|$)/
const SECTIONS = [
	["flows", new RegExp(`${PREFIX}flows\\.([^.]+)(?:\\..*)?$`)],
	["owners", new RegExp(`${PREFIX}owners\\.(\\d+)(?:\\..*)?$`)],
	["anchors", new RegExp(`${PREFIX}anchors\\.(\\d+)(?:\\..*)?$`)],
	["people", new RegExp(`${PREFIX}people\\.(\\d+)(?:\\..*)?$`)],
	["pot", new RegExp(`${PREFIX}pot\\.(\\d+)(?:\\..*)?$`)],
] as const

type Section = (typeof SECTIONS)[number][0]

/** The row an item path names: a Flow's or Account's id, or the stop row for a Milestone path. */
function itemRow(path: string): SetupRow | null {
	if (MILESTONES.test(path)) return STOP_ROW
	const [list, id] = path.split(".")
	return (list === "flows" || list === "accounts") && id !== undefined ? id : null
}

/** The row an item path names, or null when the household states no such item. */
function pathRow(path: string | undefined): SetupRow | null {
	return path === undefined ? null : itemRow(path)
}

/** The row a Flow path names: the built order for an index, or the Flow's own id (the CLI names a decimal refusal by id). */
function flowRow(key: string, written: SetupWritten): SetupRow | null {
	if (/^\d+$/.test(key)) return written.plan.flows[Number(key)]?.id ?? null
	return written.plan.flows.some((flow) => flow.id === key) ? key : null
}

/** The row the key in one section of the built plan names. */
function rowOf(section: Section, key: string, written: SetupWritten): SetupRow | null {
	const index = Number(key)
	switch (section) {
		case "flows":
			return flowRow(key, written)
		case "people":
			return written.household.people[index]?.id ?? null
		case "owners":
			return pathRow(written.household.owners?.[index]?.path)
		case "anchors":
			return pathRow(written.household.anchors[index]?.path)
		case "pot":
			return written.household.pot?.[index]?.person ?? null
	}
}

/** The row a refusal path names, or null when it names none of the save's items. */
function rowFor(path: string, written: SetupWritten | null): SetupRow | null {
	if (written === null) return null
	if (MILESTONES.test(path)) return STOP_ROW
	const taxField = taxFieldOf(path)
	if (taxField !== null) return taxField
	for (const [section, pattern] of SECTIONS) {
		const found = pattern.exec(path)
		if (found !== null) return rowOf(section, found[1] ?? "", written)
	}
	return null
}

/** The refusal of one save: the page's busy sentence, or the CLI's words and the row they name. */
export function setupRefusal(
	failure: ErrorBody | null,
	fallback: string | null,
	written: SetupWritten | null,
): SetupRefusal {
	const row =
		failure === null || failure.code === "database_busy" || failure.path === undefined
			? null
			: rowFor(failure.path, written)
	const persons = failure?.code === "database_busy" ? [] : refusedPersons(failure)
	return { row, ...(persons.length === 0 ? {} : { persons }), ...refusalWords(failure, fallback) }
}
