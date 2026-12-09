import type { Database } from "bun:sqlite"
import { countOf, keptColumns, rowKeys, TABLES, withDb } from "./oracle-read"

/** The helper a journey uses to read a phone's rows, re-exported here beside `compare`. */
export { rows } from "./oracle-read"

/**
 * What `compare` finds: whether the two databases hold the same rows, the report lines, and each
 * phone's held and review counts (A, then B).
 */
export type Comparison = {
	readonly same: boolean
	readonly report: string[]
	readonly held: readonly [number, number]
	readonly review: readonly [number, number]
}

/**
 * Compares two phones' databases the way compare.py does (`apps/openjot/docs/sync-screens.md`,
 * section 12.3), table by table, except that rows are a multiset: a duplicate row is a difference.
 * The clients never grade themselves, so the check reads the files directly.
 */
export function compare(dbA: string, dbB: string): Comparison {
	return withDb(dbA, (a) => withDb(dbB, (b) => compareOpen(a, b), true), true)
}

function compareOpen(a: Database, b: Database): Comparison {
	const report: string[] = []
	let differing = 0
	for (const table of TABLES) {
		const columns = keptColumns(a, table)
		const columnsB = keptColumns(b, table)
		if (columns.join() !== columnsB.join()) {
			report.push(`${table}: the columns differ: A ${columns.join(",")} B ${columnsB.join(",")}`)
			differing += 1
			continue
		}
		const keysA = rowKeys(a, table, columns)
		const keysB = rowKeys(b, table, columns)
		const { onlyA, onlyB } = multisetDiff(keysA, keysB)
		report.push(
			`${table}: A ${keysA.length} B ${keysB.length} differ ${onlyA.length + onlyB.length}`,
		)
		report.push(...onlyA.map((key) => `  only A ${key}`), ...onlyB.map((key) => `  only B ${key}`))
		differing += onlyA.length + onlyB.length
	}
	const held = [countOf(a, "sync_held_records"), countOf(b, "sync_held_records")] as const
	const review = [countOf(a, "sync_review"), countOf(b, "sync_review")] as const
	report.push(`A sync_held_records ${held[0]}`, `B sync_held_records ${held[1]}`)
	report.push(`A sync_review ${review[0]}`, `B sync_review ${review[1]}`)
	report.push(differing === 0 ? "SAME" : `DIFFERENT (${differing})`)
	return { same: differing === 0, report, held, review }
}

/** The keys only `a` holds and only `b` holds, each repeated by its count, sorted. */
function multisetDiff(
	a: readonly string[],
	b: readonly string[],
): { onlyA: string[]; onlyB: string[] } {
	const balance = new Map<string, number>()
	for (const key of a) balance.set(key, (balance.get(key) ?? 0) + 1)
	for (const key of b) balance.set(key, (balance.get(key) ?? 0) - 1)
	const onlyA: string[] = []
	const onlyB: string[] = []
	for (const [key, count] of balance) {
		for (let i = 0; i < count; i++) onlyA.push(key)
		for (let i = 0; i < -count; i++) onlyB.push(key)
	}
	return { onlyA: onlyA.sort(), onlyB: onlyB.sort() }
}
