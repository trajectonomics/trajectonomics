import type { Database } from "bun:sqlite"
import type { Random } from "@trajectonomics/sync-core"
import {
	applyMembership,
	type CoreRequest,
	handle,
	maintain,
	type Outcome,
	type PlanPort,
	type RelayConfig,
	type Storage,
} from "../core/index"
import { bumpWrites, totalChanges } from "./sqlite"

export type CallOptions = {
	readonly config: RelayConfig
	readonly plan: PlanPort
	readonly random: Random
	readonly clock: () => number
}

/** Runs the core, one transaction per call: its membership effects, and the write count when the call changed rows. */
export type Calls = {
	call(caller: string, request: CoreRequest): Outcome
	sweep(): void
}

/** Relay ADR 0002 decision 11's write count and the core's maintenance, both inside SQLite transactions. */
export function createCalls(db: Database, storage: Storage, options: CallOptions): Calls {
	const call = db.transaction((caller: string, request: CoreRequest): Outcome => {
		const before = totalChanges(db)
		const outcome = handle(request, {
			caller,
			now: options.clock(),
			random: options.random,
			plan: options.plan,
			config: options.config,
			storage,
		})
		applyMembership(storage, outcome.effects)
		if (totalChanges(db) > before) bumpWrites(db)
		return outcome
	})
	const sweep = db.transaction(() => maintain(storage, options.clock(), options.config))
	return { call: (caller, request) => call(caller, request), sweep: () => sweep() }
}
