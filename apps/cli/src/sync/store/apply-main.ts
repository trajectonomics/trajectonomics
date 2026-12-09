import type { Database } from "bun:sqlite"
import { compareClocks, type RecordState } from "@trajectonomics/sync-core"
import { keyOf, SCENARIO } from "./mapping"
import { fieldClock, flagField, orDefault } from "./record-fields"

/**
 * The live scenario that keeps the ledger's main-plan mark, and the live main rows that lose it to
 * a later claim (cli ADR-0095 §4). `winner` is a record key; `demoted` are ids of stored rows that
 * were not in the batch and must be unmarked.
 */
export type MainPlan = { winner: string | null; demoted: string[] }

type Claim = { id: string; clock: string; inBatch: boolean }

/** A record's claim to the mark: live, marked main, with the clock of that mark. */
function claimOf(record: RecordState): Claim | null {
	const live = !orDefault(() => flagField(record, "deleted"), false)
	const main = orDefault(() => flagField(record, "main"), false)
	if (!live || !main) return null
	return { id: record.id, clock: fieldClock(record, "main") ?? "", inBatch: true }
}

function liveMainIds(db: Database): string[] {
	return db
		.query<{ id: string }, []>("SELECT id FROM scenario WHERE main = 1 AND deleted_at IS NULL")
		.all()
		.map((row) => row.id)
}

/** The clock of a stored scenario's `main` field, from its sync record in `spaceId`; "" when it has none. */
function storedMainClock(db: Database, spaceId: string, id: string): string {
	const row = db
		.query<{ fields: string }, [string, string, string]>(
			"SELECT fields FROM sync_record WHERE space_id = ?1 AND type = ?2 AND id = ?3",
		)
		.get(spaceId, SCENARIO, id)
	if (row === null) return ""
	const fields = JSON.parse(row.fields) as Record<string, [unknown, string] | undefined>
	return fields["main"]?.[1] ?? ""
}

/** The later claim wins: the greater `main` clock, and on a tie the greater id, so every device agrees. */
function later(a: Claim, b: Claim): Claim {
	const order = compareClocks(a.clock, b.clock)
	return order > 0 || (order === 0 && a.id > b.id) ? a : b
}

/**
 * Decides which live scenario keeps the main plan, across the batch and the ledger's stored main
 * row (ADR-0095 §4, "One main scenario"). The unique index allows one, so every other claim is
 * unmarked, and that unmarking is recorded as a local edit. A claim whose key is in `excluded` is
 * left out: the batch refused that record, so it cannot keep the plan.
 */
export function mainPlanOf(
	db: Database,
	spaceId: string,
	records: readonly RecordState[],
	excluded: ReadonlySet<string>,
): MainPlan {
	const scenarios = records.filter((record) => record.type === SCENARIO)
	const batchIds = new Set(scenarios.map((record) => record.id))
	const claims: Claim[] = []
	for (const record of scenarios) {
		const claim = claimOf(record)
		if (claim !== null && !excluded.has(keyOf(SCENARIO, record.id))) claims.push(claim)
	}
	for (const id of liveMainIds(db)) {
		if (!batchIds.has(id) && !excluded.has(keyOf(SCENARIO, id))) {
			claims.push({ id, clock: storedMainClock(db, spaceId, id), inBatch: false })
		}
	}
	if (claims.length === 0) return { winner: null, demoted: [] }
	const winner = claims.reduce(later)
	return {
		winner: keyOf(SCENARIO, winner.id),
		demoted: claims.filter((claim) => claim !== winner && !claim.inBatch).map((c) => c.id),
	}
}

/** True when a record claims the main plan and the claim lost it. */
export function lostMainPlan(record: RecordState, plan: MainPlan): boolean {
	return (
		record.type === SCENARIO &&
		claimOf(record) !== null &&
		plan.winner !== keyOf(SCENARIO, record.id)
	)
}
