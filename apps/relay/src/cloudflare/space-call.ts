import type { Random } from "@trajectonomics/sync-core"
import {
	type CoreRequest,
	handle,
	type Outcome,
	type RelayConfig,
	type Storage,
} from "../core/index"
import type { SqlDb } from "../sql/db"
import {
	NEXT_MAINTENANCE,
	nextClock,
	readPause,
	readState,
	writePause,
	writeState,
} from "./object-state"
import { queueRole } from "./outbox"
import { advancePause } from "./pause"
import { type PlanDetail, resolvedOrUncovered } from "./plan"
import { MAINTENANCE_MS } from "./space-alarm"
import { healAfter } from "./space-heal"

/** Everything one call on a space needs, with its plans already read. */
export type SpaceCallInput = {
	readonly db: SqlDb
	readonly storage: Storage
	readonly spaceId: string
	readonly caller: string
	readonly request: CoreRequest
	readonly now: number
	readonly random: Random
	readonly config: RelayConfig
	readonly plans: ReadonlyMap<string, PlanDetail>
	/** The callers healed in this object's lifetime (relay ADR 0002, decision 6). */
	readonly healed: Set<string>
}

/**
 * One call, run inside the object's transaction: the owner's pause clock, the core's `handle`, one outbox row
 * per membership effect (each raising the membership clock), then healing. The caller announces the effects
 * after the commit.
 */
export function runSpaceCall(input: SpaceCallInput): Outcome {
	const meta = input.storage.space(input.spaceId).meta()
	if (meta !== undefined) advanceOwnerPause(input, meta.state.owner)
	const outcome = handle(input.request, {
		caller: input.caller,
		now: input.now,
		random: input.random,
		plan: resolvedOrUncovered(input.plans),
		config: input.config,
		storage: input.storage,
	})
	for (const effect of outcome.effects) {
		if (effect.kind === "membership") {
			queueRole(input.db, effect.account_id, effect.role, nextClock(input.db), input.now)
		}
	}
	healAfter(input, outcome.response.status, meta !== undefined)
	startMaintenanceOnce(input)
	return outcome
}

/** A space's first call that leaves it stored starts its hourly maintenance clock. */
function startMaintenanceOnce(input: SpaceCallInput): void {
	if (readState(input.db, NEXT_MAINTENANCE) !== undefined) return
	if (input.storage.space(input.spaceId).meta() === undefined) return
	writeState(input.db, NEXT_MAINTENANCE, input.now + MAINTENANCE_MS)
}

/** Moves the pause clock on the owner's plan status, which the call has already read. */
function advanceOwnerPause(input: SpaceCallInput, owner: string): void {
	const status = input.plans.get(owner)
	if (status === undefined) return
	writePause(input.db, advancePause(readPause(input.db), status, input.now))
}
