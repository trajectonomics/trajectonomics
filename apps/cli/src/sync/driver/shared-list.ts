import { memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { listSpaces, readSpace, syncEnabled } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { loadSpace } from "./load"
import { textField } from "./record-values"
import { depsOf, type Session } from "./session"
import { liveRecord } from "./shared"
import { type MonthView, type PlanView, summariesOf } from "./shared-views"

export type { MonthView, PlanView }

/** One summary space shared with this account, as `sync shared` lists it. */
export type SharedRow = {
	readonly spaceId: string
	readonly name: string | null
	readonly owner: { readonly accountId: string; readonly name: string | null }
	readonly role: string
	readonly plan: PlanView | null
	readonly months: readonly MonthView[]
	readonly invalid: number
}

/**
 * Every summary space shared with this account (ADR-0095 §12), in space-id order, read from this
 * device's tables only: spaces of kind `summary` this account is a member of but does not own, and that
 * its owner has not deleted. Each summary record is read without its `deleted` field and validated; one
 * that fails is counted in `invalid` and not shown.
 */
export async function sharedOf(session: Session): Promise<SharedRow[] | AppError> {
	if (!syncEnabled(session.db)) return fail("sync_not_set_up")
	const rows: SharedRow[] = []
	for (const spaceId of listSpaces(session.db)) {
		const row = await rowOf(session, spaceId)
		if (isAppError(row)) return row
		if (row !== undefined) rows.push(row)
	}
	return rows
}

async function rowOf(session: Session, spaceId: string): Promise<SharedRow | AppError | undefined> {
	const held = readSpace(session.db, spaceId)
	if (held === null || held.kind !== "summary") return undefined
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return undefined
	const mine = memberOf(loaded.state.logState, session.keys.accountId)
	if (mine === undefined || mine.role === "owner") return undefined
	const ownerId = loaded.state.logState.owner
	const shown = summariesOf(readRecords(session.db, spaceId))
	return {
		spaceId,
		name: textField(liveRecord(session.db, spaceId, "sync.space", "space"), "name"),
		owner: {
			accountId: ownerId,
			name: textField(liveRecord(session.db, spaceId, "sync.card", ownerId), "name"),
		},
		role: mine.role,
		plan: shown.plan,
		months: shown.months,
		invalid: shown.invalid,
	}
}
