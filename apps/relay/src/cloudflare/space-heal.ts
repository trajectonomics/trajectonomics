import { memberOf } from "@trajectonomics/sync-core"
import type { Storage } from "../core/index"
import type { SqlDb } from "../sql/db"
import { MEMBERSHIP_CLOCK, nextClock, readState } from "./object-state"
import { queueIfIdle, queueRole } from "./outbox"

/** What healing needs from one call: the object, the caller, and whether the space existed before the call. */
export type HealInput = {
	readonly db: SqlDb
	readonly storage: Storage
	readonly spaceId: string
	readonly caller: string
	readonly now: number
	readonly healed: Set<string>
}

/**
 * Heals an account list (relay ADR 0002, decision 6). A `404` on a space that existed queues `null` for the
 * caller, once per caller in this object's lifetime, so a stranger's repeated calls write nothing more. A
 * member's first `2xx` in this object's lifetime queues their current role at the current clock, unless a
 * delivery is already pending. Other answers change nothing.
 */
export function healAfter(input: HealInput, status: number, existed: boolean): void {
	if (status === 404 && existed) {
		const key = `null:${input.caller}`
		if (input.healed.has(key)) return
		input.healed.add(key)
		queueRole(input.db, input.caller, null, nextClock(input.db), input.now)
		return
	}
	if (status < 200 || status >= 300 || input.healed.has(input.caller)) return
	const meta = input.storage.space(input.spaceId).meta()
	const role = meta === undefined ? undefined : memberOf(meta.state, input.caller)?.role
	if (role === undefined) return
	input.healed.add(input.caller)
	queueIfIdle(input.db, input.caller, role, readState(input.db, MEMBERSHIP_CLOCK) ?? 0, input.now)
}
