/**
 * The two relay answers the Sync panel reads: `GET /v1/me` (its `spaces`) and one page of
 * `GET /v1/spaces/{id}/log`. Each parser returns undefined for any answer it does not recognise, so a
 * changed or hostile answer makes its space unreadable instead of wrong. Pure: no I/O, no clock.
 */
import type { MeSpace } from "./sync-spaces"
import { isRecord, isRole, isSpaceId } from "./sync-values"

/** Reads `GET /v1/me`: every row a well-formed space id with a known role, or undefined if any row is not. */
export function parseMeSpaces(body: unknown): MeSpace[] | undefined {
	if (!isRecord(body) || !Array.isArray(body["spaces"])) return undefined
	const spaces: MeSpace[] = []
	for (const row of body["spaces"]) {
		const space = readMeSpace(row)
		if (space === undefined) return undefined
		spaces.push(space)
	}
	return spaces
}

function readMeSpace(row: unknown): MeSpace | undefined {
	if (!isRecord(row)) return undefined
	const { space_id, role } = row
	return isSpaceId(space_id) && isRole(role) ? { space_id, role } : undefined
}

/** One page of a space's log: its entries, whether more follow, and whether the space is deleted. */
export type LogPage = {
	readonly entries: readonly unknown[]
	readonly more: boolean
	/** The relay sends a `notice` only for a deleted space, and still serves that space's log. */
	readonly deleted: boolean
}

export function parseLogPage(body: unknown): LogPage | undefined {
	if (!isRecord(body)) return undefined
	const { entries, more } = body
	if (!Array.isArray(entries)) return undefined
	return { entries, more: more === true, deleted: "notice" in body }
}

/** The `after` that reads the page following one: the `n` of its last entry, or undefined without one. */
export function lastNumber(entries: readonly unknown[]): number | undefined {
	const last: unknown = entries.at(-1)
	if (!isRecord(last)) return undefined
	const { n } = last
	return typeof n === "number" && Number.isSafeInteger(n) ? n : undefined
}

/** A string field of a relay answer, such as a 410's `reason` or a refusal's `error`, or undefined. */
export function stringField(body: unknown, name: string): string | undefined {
	if (!isRecord(body)) return undefined
	const value = body[name]
	return typeof value === "string" ? value : undefined
}
