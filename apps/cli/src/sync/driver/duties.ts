import { isAdministrator, memberOf, replayLog, resignTargets } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { dropResignOwed, readResignOwed } from "../store/resign-owed"
import { readSpace } from "../store/tables"
import { type Loaded, loadSpace } from "./load"
import { appendEntryIf } from "./member-entry"
import { type SummaryDuty, writePlanSummary } from "./plan-summary"
import { type ResignedDuty, resignEntry } from "./resign"
import { depsOf, type Session } from "./session"
import { spacesToSync } from "./spaces"

/** One automatic `rotate` a push wrote: its space and the entry number it posted (cli ADR-0095 §11). */
export type RotatedDuty = { readonly spaceId: string; readonly n: number }

/** What the duties runner ran on one push: the rotations, the re-signs, and the plan summaries it wrote. */
export type Duties = {
	readonly rotated: readonly RotatedDuty[]
	readonly resigned: readonly ResignedDuty[]
	readonly summaries: readonly SummaryDuty[]
}

/**
 * Runs this device's duties on every space it syncs (cli ADR-0095 §10 and §11). The automatic `rotate` runs first:
 * on a non-personal space this account administers, while leavers wait in `rotationPending`, it posts the `rotate`
 * entry, which also records the re-sign those leavers are owed. The owed re-signs then run in entry order per space;
 * an item runs only when its entry is held, this account wrote it, it still owes a re-sign, and this account still
 * administers the space at the head. A finished re-sign is dropped, and any other item is dropped as never landed or
 * no longer this account's to run. A space its owner deleted runs neither: no rotate is posted, and its owed items
 * are dropped with no relay call (#1554, item 7). A failed duty stops the run and keeps its item. Last, the
 * plan-summary duty writes each owned summary space its ledger's summary when it changed (§12); the push rounds then
 * send it.
 */
export async function runDuties(session: Session): Promise<Duties | AppError> {
	const rotated: RotatedDuty[] = []
	for (const spaceId of spacesToSync(session.db)) {
		const wrote = await rotateInSpace(session, spaceId, rotated)
		if (isAppError(wrote)) return wrote
	}
	const resigned: ResignedDuty[] = []
	for (const spaceId of spacesToSync(session.db)) {
		const ran = await dutiesInSpace(session, spaceId, resigned)
		if (isAppError(ran)) return ran
	}
	const summaries = await summariesInSpaces(session)
	if (isAppError(summaries)) return summaries
	return { rotated, resigned, summaries }
}

async function summariesInSpaces(session: Session): Promise<SummaryDuty[] | AppError> {
	const summaries: SummaryDuty[] = []
	for (const spaceId of spacesToSync(session.db)) {
		const wrote = await writePlanSummary(session, spaceId)
		if (isAppError(wrote)) return wrote
		if (wrote !== undefined) summaries.push(wrote)
	}
	return summaries
}

async function rotateInSpace(
	session: Session,
	spaceId: string,
	rotated: RotatedDuty[],
): Promise<AppError | undefined> {
	const row = readSpace(session.db, spaceId)
	if (row === null || row.kind === "personal") return undefined
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return undefined
	const state = loaded.state.logState
	if (state.rotationPending.length === 0) return undefined
	const role = memberOf(state, session.keys.accountId)?.role
	if (role === undefined || !isAdministrator(role)) return undefined
	const appended = await appendEntryIf(
		session,
		spaceId,
		"rotate",
		{},
		(next) => next.rotationPending.length > 0,
	)
	if (isAppError(appended)) return appended
	if (appended !== "skipped") rotated.push({ spaceId, n: appended.n })
	return undefined
}

async function dutiesInSpace(
	session: Session,
	spaceId: string,
	duties: ResignedDuty[],
): Promise<AppError | undefined> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	for (const item of readResignOwed(session.db, spaceId)) {
		if (!owedRun(loaded, session.keys.accountId, item.n)) {
			dropResignOwed(session.db, spaceId, item.n)
			continue
		}
		const summary = await resignEntry(session, spaceId, item)
		if (isAppError(summary)) return summary
		dropResignOwed(session.db, spaceId, item.n)
		duties.push({ spaceId, ...summary })
	}
	return undefined
}

function owedRun(loaded: Loaded, me: string, n: number): boolean {
	if (loaded.state.deleted) return false
	const logState = loaded.state.logState
	const entry = loaded.state.entries.find((candidate) => candidate.n === n)
	if (entry === undefined || entry.author !== me) return false
	const role = memberOf(logState, me)?.role
	if (role === undefined || !isAdministrator(role)) return false
	const before = replayLog(loaded.state.entries.slice(0, n), { spaceId: logState.space_id })
	return before.ok && resignTargets(before.state, entry).length > 0
}
