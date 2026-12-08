import { maintain, type RelayConfig, type Storage } from "../core/index"
import type { SqlDb } from "../sql/db"
import { NEXT_MAINTENANCE, readPause, readState, writePause, writeState } from "./object-state"
import { deliverDue, nextDueAt, type OutboxRow } from "./outbox"
import { advancePause, historyNowOf } from "./pause"
import type { PlanDetail, PlanSource } from "./plan"

/** Maintenance runs hourly (relay ADR 0002, decision 8). */
export const MAINTENANCE_MS = 3_600_000
/** When the owner's plan can't be read, the run skips history and tries again after this. */
export const MAINTENANCE_RETRY_MS = 300_000

export type AlarmInput = {
	readonly db: SqlDb
	readonly storage: Storage
	readonly spaceId: string
	readonly now: number
	readonly config: RelayConfig
	readonly plans: PlanSource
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

/**
 * One maintenance run. The owner's plan is read first, to move the pause clock. If it can't be read the run is
 * skipped, history included, and retried soon: an unread lapse must not age history.
 */
async function runMaintenance(input: AlarmInput): Promise<void> {
	const owner = input.storage.space(input.spaceId).meta()?.state.owner
	let status: PlanDetail | undefined
	try {
		status = owner === undefined ? undefined : await input.plans.statusOf(owner, input.now)
	} catch (error) {
		console.error("relay: a space's plan could not be read; history is not pruned", error)
		writeState(input.db, NEXT_MAINTENANCE, input.now + MAINTENANCE_RETRY_MS)
		return
	}
	input.transaction(() => {
		if (status !== undefined)
			writePause(input.db, advancePause(readPause(input.db), status, input.now))
		const historyNow =
			status === undefined ? input.now : historyNowOf(readPause(input.db), input.now)
		maintain(input.storage, input.now, input.config, { historyNow })
	})
	writeState(input.db, NEXT_MAINTENANCE, input.now + MAINTENANCE_MS)
}
