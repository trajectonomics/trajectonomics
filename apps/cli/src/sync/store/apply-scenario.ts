import type { Database } from "bun:sqlite"
import type { RecordState } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { contentHash } from "../../store/canonical"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import type { ScenarioRow } from "../../store/rows"
import { canonicalScenarioDocument } from "../../store/scenario-rows"
import type { MainPlan } from "./apply-main"
import { keyOf, type LocalRecord, localRowOf, rowOf, SCENARIO } from "./mapping"
import { malformed, refuse, refuseWith } from "./refusal"

function nameTakenByOther(db: Database, name: string, id: string): boolean {
	return (
		db
			.query(
				`SELECT 1 FROM scenario WHERE entity_id = ?1 AND name = ?2 AND deleted_at IS NULL
				AND id <> ?3 LIMIT 1`,
			)
			.get(PERSONAL_ENTITY_ID, name, id) !== null
	)
}

function scenarioExists(db: Database, id: string): boolean {
	return (
		db
			.query("SELECT 1 FROM scenario WHERE id = ?1 AND entity_id = ?2")
			.get(id, PERSONAL_ENTITY_ID) !== null
	)
}

/**
 * A live scenario passes the checks a save runs (cli ADR-0024): a name, a free live name, and a
 * document that is a Scenario in canonical text, whose hash is the one the record states.
 */
function checkLive(ctx: Ctx, row: ScenarioRow): void {
	if (row.name === "") refuse("invalid_input")
	if (nameTakenByOther(ctx.db, row.name, row.id)) refuse("scenario_name_taken")
	let document: unknown
	try {
		document = JSON.parse(row.document)
	} catch {
		malformed()
	}
	const canonical = canonicalScenarioDocument(document)
	if (isAppError(canonical)) refuseWith(canonical)
	if (canonical !== row.document || contentHash(canonical) !== row.contentHash) malformed()
}

/** Writes the row. Its `main` is the plan's decision, not the record's: only the winner keeps it. */
function writeScenario(db: Database, row: ScenarioRow, main: boolean): void {
	db.run(
		`INSERT INTO scenario (id, entity_id, name, document, content_hash, forked_from, household,
		tax, notes, main, unstated, version, created_at, updated_at, deleted_at)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
		ON CONFLICT (id) DO UPDATE SET entity_id = excluded.entity_id, name = excluded.name,
		document = excluded.document, content_hash = excluded.content_hash,
		forked_from = excluded.forked_from, household = excluded.household, tax = excluded.tax,
		notes = excluded.notes, main = excluded.main, unstated = excluded.unstated,
		version = excluded.version, created_at = excluded.created_at,
		updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
		[
			row.id,
			row.entityId,
			row.name,
			row.document,
			row.contentHash,
			row.forkedFrom,
			row.household,
			row.tax,
			row.notes,
			main ? 1 : 0,
			row.unstated,
			row.version,
			row.createdAt,
			row.updatedAt,
			row.deletedAt,
		],
	)
}

/**
 * Writes one synced scenario. A tombstoned one is never the main plan (the restore refuses that
 * pairing), and a live one is the main plan only when the plan names it (cli ADR-0095 §4).
 */
export function applyScenario(ctx: Ctx, record: RecordState, plan: MainPlan): LocalRecord {
	const row = rowOf(SCENARIO, record)
	if (row.entityId !== PERSONAL_ENTITY_ID) refuse("other-entity")
	const live = row.deletedAt === null
	if (live) checkLive(ctx, row)
	if (row.forkedFrom !== null && !scenarioExists(ctx.db, row.forkedFrom)) refuse("invalid_input")
	const main = live && row.main && plan.winner === keyOf(SCENARIO, row.id)
	writeScenario(ctx.db, row, main)
	return localRowOf(ctx.db, SCENARIO, row.id)
}
