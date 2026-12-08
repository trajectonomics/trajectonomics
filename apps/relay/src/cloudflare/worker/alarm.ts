import type { Storage } from "../../core/index"
import type { SqlDb } from "../../sql/db"
import type { LapseGate } from "../billing/plan-source"
import { relayConfigOf, type WorkerConfig } from "../config"
import { storedEpoch, tableExists } from "../object-state"
import type { OutboxRow } from "../outbox"
import type { PlanSource } from "../plan"
import { nextWakeAt, runAlarm } from "../space-alarm"
import { deliverMembership } from "./deliver"
import type { Env } from "./env"

/** What a space object's alarm needs from the object. */
export type AlarmHost = {
	readonly ctx: DurableObjectState
	readonly env: Env
	readonly db: SqlDb
	readonly config: WorkerConfig
	readonly plans: PlanSource
	readonly lapses: LapseGate | undefined
	readonly closeSockets: () => void
	readonly storageFor: (spaceId: string) => Storage
}

/** A space object's alarm: deliver the due rows and run maintenance when due, then set the next alarm. */
export async function runObjectAlarm(host: AlarmHost): Promise<void> {
	if (!tableExists(host.db, "spaces")) return
	const spaceId = host.ctx.id.name
	if (spaceId === undefined) throw new Error("a space's alarm needs its id as the object's name")
	await runAlarm({
		db: host.db,
		storage: host.storageFor(spaceId),
		spaceId,
		now: Date.now(),
		config: relayConfigOf(host.config),
		plans: host.plans,
		lapses: host.lapses,
		onLapsed: host.closeSockets,
		transaction: (fn) => host.ctx.storage.transactionSync(fn),
		deliver: (row: OutboxRow) => deliverMembership(host.env, spaceId, row, storedEpoch(host.db)),
	})
	await rearm(host.ctx, host.db)
}

/** Sets the alarm for the earliest pending delivery or maintenance, and clears it when there is none. */
export async function rearm(ctx: DurableObjectState, db: SqlDb): Promise<void> {
	if (!tableExists(db, "spaces")) return
	const at = nextWakeAt(db)
	if (at === undefined) await ctx.storage.deleteAlarm()
	else await ctx.storage.setAlarm(at)
}
