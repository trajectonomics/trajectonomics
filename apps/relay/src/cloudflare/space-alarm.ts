import { maintain, type RelayConfig, type Storage } from "../core/index"
import type { SqlDb } from "../sql/db"
import type { LapseGate } from "./billing/plan-source"
import { deleteLapsed } from "./lapse-delete"
import { NEXT_MAINTENANCE, readPause, readState, writePause, writeState } from "./object-state"
import { deliverDue, nextDueAt, type OutboxRow } from "./outbox"
import { advancePause, historyNowOf } from "./pause"
import type { PlanDetail, PlanSource } from "./plan"

/** Maintenance runs hourly (relay ADR 0002, decision 8). */
export const MAINTENANCE_MS = 3_600_000
/** When the owner's plan or lapse can't be read, the run skips history and tries again after this. */
export const MAINTENANCE_RETRY_MS = 300_000

export type AlarmInput = {
	readonly db: SqlDb
	readonly storage: Storage
	readonly spaceId: string
	readonly now: number
	readonly config: RelayConfig
	readonly plans: PlanSource
	/** Billing's lapse gate; `undefined` while billing is off. */
	readonly lapses: LapseGate | undefined
	/** Called once a lapsed space's deletion has committed: its live sockets close (relay ADR 0002, decision 7). */
	readonly onLapsed: () => void
	readonly transaction: <T>(fn: () => T) => T
	readonly deliver: (row: OutboxRow) => Promise<void>
}

/** When the alarm must next run: the earliest pending delivery, or the maintenance clock, whichever is sooner. */
export function nextWakeAt(db: SqlDb): number | undefined {
	const times = [nextDueAt(db), readState(db, NEXT_MAINTENANCE)].filter(
		(time): time is number => time !== undefined,
	)
	return times.length === 0 ? undefined : Math.min(...times)
}

/** The alarm, idempotent: deliver the due membership rows, then run maintenance if it is due. */
export async function runAlarm(input: AlarmInput): Promise<void> {
	await deliverDue(input.db, input.now, input.deliver)
	const due = readState(input.db, NEXT_MAINTENANCE)
	if (due !== undefined && due <= input.now) await runMaintenance(input)
}

/** What the owner's plan and lapse say, read before the transaction. */
type OwnerRead = { readonly status: PlanDetail | undefined; readonly deletable: boolean }

/**
 * One maintenance run. The owner's lapse is recorded and read first, then its plan moves the pause clock. If either
 * can't be read the run is skipped, history included, and retried soon: an unread lapse must not age history.
 */
async function runMaintenance(input: AlarmInput): Promise<void> {
	const owner = input.storage.space(input.spaceId).meta()?.state.owner
	const read = await readOwner(input, owner)
	if (read === undefined) {
		writeState(input.db, NEXT_MAINTENANCE, input.now + MAINTENANCE_RETRY_MS)
		return
	}
	const deleted = input.transaction(() => {
		if (read.status !== undefined) {
			writePause(input.db, advancePause(readPause(input.db), read.status, input.now))
		}
		const gone = read.deletable && deleteLapsed(input.db, input.storage, input.spaceId, input.now)
		const historyNow =
			read.status === undefined ? input.now : historyNowOf(readPause(input.db), input.now)
		maintain(input.storage, input.now, input.config, { historyNow })
		return gone
	})
	if (deleted) input.onLapsed()
	writeState(input.db, NEXT_MAINTENANCE, input.now + MAINTENANCE_MS)
}

/** The owner's plan and deletion gate, or `undefined` when either read fails. */
async function readOwner(
	input: AlarmInput,
	owner: string | undefined,
): Promise<OwnerRead | undefined> {
	try {
		const deletable =
			owner !== undefined && input.lapses !== undefined
				? await input.lapses.refresh(owner, input.now)
				: false
		const status = owner === undefined ? undefined : await input.plans.statusOf(owner, input.now)
		return { status, deletable }
	} catch (error) {
		console.error("relay: a space's plan could not be read; history is not pruned", error)
		return undefined
	}
}
