import type { RecordState } from "@trajectonomics/sync-core"
import { ACCOUNT, ENTITY, SCENARIO, TRANSACTION } from "./mapping"
import { fieldValue, flagField, optionalText, orDefault } from "./record-fields"

/** A record's deletion flag; a malformed one reads as live, and its own attempt refuses it. */
export function isDeleted(record: RecordState): boolean {
	return orDefault(() => flagField(record, "deleted"), false)
}

function compareText(a: string, b: string): number {
	if (a < b) return -1
	return a > b ? 1 : 0
}

function sortById(records: readonly RecordState[]): RecordState[] {
	return [...records].sort((a, b) => compareText(a.id, b.id))
}

function dateOf(record: RecordState): string {
	const date = fieldValue(record, "date")
	return typeof date === "string" ? date : ""
}

function parentOf(account: RecordState): string | null {
	return orDefault(() => optionalText(account, "parent"), null)
}

/**
 * Accounts with every parent before its children, the smallest id first among those ready. A
 * parent outside the batch is ready already, and a cycle is broken at its smallest id, which the
 * chart then refuses.
 */
function parentsFirst(accounts: readonly RecordState[]): RecordState[] {
	const ids = new Set(accounts.map((account) => account.id))
	const waiting = sortById(accounts)
	const placed = new Set<string>()
	const order: RecordState[] = []
	while (waiting.length > 0) {
		const ready = waiting.findIndex((account) => {
			const parent = parentOf(account)
			return parent === null || !ids.has(parent) || placed.has(parent)
		})
		const [next] = waiting.splice(Math.max(ready, 0), 1)
		if (next === undefined) break
		placed.add(next.id)
		order.push(next)
	}
	return order
}

/**
 * The order a batch is written in (cli ADR-0095 §6), so two devices that apply the same records
 * from the same rows reach the same result: live entities by id; live accounts, parents before
 * children; transactions by date, then id; scenarios by id; then the deletes in reverse, accounts
 * children first, then entities. A deleted transaction or scenario keeps its place in its own pass.
 */
export function canonicalOrder(records: readonly RecordState[]): RecordState[] {
	const ofType = (type: string): RecordState[] => records.filter((r) => r.type === type)
	const entities = ofType(ENTITY)
	const accounts = ofType(ACCOUNT)
	const live = (list: readonly RecordState[]) => list.filter((r) => !isDeleted(r))
	const gone = (list: readonly RecordState[]) => list.filter((r) => isDeleted(r))
	const transactions = [...ofType(TRANSACTION)].sort(
		(a, b) => compareText(dateOf(a), dateOf(b)) || compareText(a.id, b.id),
	)
	return [
		...sortById(live(entities)),
		...parentsFirst(live(accounts)),
		...transactions,
		...sortById(ofType(SCENARIO)),
		...parentsFirst(gone(accounts)).reverse(),
		...sortById(gone(entities)).reverse(),
	]
}
