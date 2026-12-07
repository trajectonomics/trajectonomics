import { type LogEntry, type LogState, memberOf, takesRightAway } from "@trajectonomics/sync-core"
import type { Deps } from "./request"
import { isRole } from "./roles"

/** Whether an account's plan covers it now. */
export const covered = (deps: Deps, accountId: string): boolean =>
	deps.plan.statusOf(accountId, deps.now).covered

/**
 * Whether a lapsed space's plan refuses a log entry (relay ADR 0001, decision 7; ADR 0002, decision 10).
 * A lapse refuses `add`, a `transfer` to anyone, and a `set-role` that gives a right. A transfer is
 * also refused when the new owner's plan doesn't cover them, lapsed or not.
 */
export function logRefused(deps: Deps, state: LogState, entry: LogEntry): boolean {
	const body = entry.body
	if (entry.kind === "transfer") {
		const next = body["account_id"]
		return !covered(deps, state.owner) || (typeof next === "string" && !covered(deps, next))
	}
	if (covered(deps, state.owner)) return false
	if (entry.kind === "add") return true
	if (entry.kind !== "set-role") return false
	const id = body["account_id"]
	const target = typeof id === "string" ? memberOf(state, id) : undefined
	const granted = body["role"]
	return target !== undefined && isRole(granted) && !takesRightAway(target.role, granted)
}
