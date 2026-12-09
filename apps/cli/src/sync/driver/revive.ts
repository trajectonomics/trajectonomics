import type { Database } from "bun:sqlite"
import type { JsonValue } from "@trajectonomics/sync-core"
import { readRecords } from "../store/tables-records"
import { isGone } from "./record-values"
import type { Edit } from "./shared"

/**
 * The edits that write a sharing record's values (ADR-0010, decision 6), reviving it when the record this space holds
 * is a tombstone: `deleted: false` goes with the values, at the same fresh clock each edit takes, so the merged record
 * is live again on every device. A record that is absent or already live needs no revival.
 */
export function liveEdits(
	db: Database,
	spaceId: string,
	type: string,
	id: string,
	values: Readonly<Record<string, JsonValue>>,
): Edit[] {
	const held = readRecords(db, spaceId).find((record) => record.type === type && record.id === id)
	const edits: Edit[] =
		held !== undefined && isGone(held) ? [{ type, id, field: "deleted", value: false }] : []
	for (const [field, value] of Object.entries(values)) edits.push({ type, id, field, value })
	return edits
}
