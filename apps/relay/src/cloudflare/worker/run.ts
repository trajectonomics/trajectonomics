import type { CoreRequest, Outcome, Storage } from "../../core/index"
import { createMemoryStorage } from "../../memory/index"
import type { SqlDb } from "../../sql/db"
import { createSqlStorage } from "../../sql/storage"
import { plansForCall } from "../call-plans"
import { relayConfigOf, type WorkerConfig } from "../config"
import { ensureObjectSchema } from "../object-schema"
import { SPACE_OBJECT_TABLES, tableExists } from "../object-state"
import { spaceObjectStorage } from "../object-storage"
import type { PlanSource } from "../plan"
import { runSpaceCall } from "../space-call"
import { isCreate } from "../worker-route"
import { rearm } from "./alarm"
import { workerRandom } from "./env"
import { announce } from "./sockets"

/** What a space object's calls need from the object. */
export type SpaceHost = {
	readonly ctx: DurableObjectState
	readonly db: SqlDb
	readonly config: WorkerConfig
	readonly plans: PlanSource
	readonly healed: Set<string>
}

/** The store the core sees: the space's own when its tables exist, an empty one before creation. */
export function storageOf(host: SpaceHost, spaceId: string): Storage {
	return tableExists(host.db, "spaces")
		? spaceObjectStorage(createSqlStorage(host.db), spaceId)
		: createMemoryStorage()
}

/** Brings the object's database to the current schema. */
export function migrateSpace(host: SpaceHost): void {
	ensureObjectSchema(
		host.ctx.storage.sql,
		(fn) => host.ctx.storage.transactionSync(fn),
		SPACE_OBJECT_TABLES,
	)
}

/**
 * One call on a space: its plans are read, then the core runs in one transaction, then the live sockets hear
 * the effects and the alarm is set again.
 */
export async function runCall(
	host: SpaceHost,
	caller: string,
	spaceId: string,
	request: CoreRequest,
): Promise<Outcome> {
	const name = host.ctx.id.name
	if (name !== undefined && name !== spaceId) {
		throw new Error(`object ${name} was asked for ${spaceId}`)
	}
	const create = isCreate(request)
	if (create && !tableExists(host.db, "spaces")) migrateSpace(host)
	const storage = storageOf(host, spaceId)
	const plans = await plansForCall({
		source: host.plans,
		storage,
		spaceId,
		caller,
		body: request.body,
		create,
		now: Date.now(),
	})
	const outcome = host.ctx.storage.transactionSync(() =>
		runSpaceCall({
			db: host.db,
			storage,
			spaceId,
			caller,
			request,
			now: Date.now(),
			random: workerRandom,
			config: relayConfigOf(host.config),
			plans,
			healed: host.healed,
		}),
	)
	announce(host.ctx, outcome)
	await rearm(host.ctx, host.db)
	return outcome
}
