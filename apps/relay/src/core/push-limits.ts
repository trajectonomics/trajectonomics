import type { PushChange } from "@trajectonomics/sync-core"
import type { Causes } from "./cause"
import type { SpaceView } from "./gate"
import { rateRefusal } from "./rate"
import { type CoreResponse, type Deps, refuse } from "./request"

/**
 * The plan, the size cap and the hourly limit, in that order. A lapsed plan takes only re-signs. A
 * push that adds no bytes (only re-signs) passes the size cap even over it, and a change whose
 * cause passed skips the hourly limit.
 */
export function limitRefusal(
	changes: readonly PushChange[],
	causes: Causes,
	view: SpaceView,
	deps: Deps,
): CoreResponse | undefined {
	const plan = deps.plan.statusOf(view.meta.state.owner, deps.now)
	if (!plan.covered && !changes.every((_, index) => causes.resign[index] === true)) {
		return refuse(402, "lapsed")
	}
	const sized = changes.reduce(
		(sum, change, index) => (causes.resign[index] ? sum : sum + change.ciphertext.length),
		0,
	)
	if (sized > 0 && plan.sizeCap !== null && view.meta.bytes + sized > plan.sizeCap) {
		return refuse(413, "space-full")
	}
	const counted = causes.exempt.filter((exempt) => !exempt).length
	return rateRefusal(view.store, deps.caller, counted, deps.now, deps.config.rateLimitPerHour)
}
