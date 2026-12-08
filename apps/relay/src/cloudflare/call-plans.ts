import type { Storage } from "../core/index"
import { type PlanDetail, type PlanSource, resolvePlans } from "./plan"
import { namedAccountOf } from "./worker-route"

export type CallPlansInput = {
	readonly source: PlanSource
	readonly storage: Storage
	readonly spaceId: string
	readonly caller: string
	readonly body: unknown
	readonly create: boolean
	readonly now: number
}

/** The plans one call reads before it runs: the caller's on a create, the owner's, and any account a log append names. */
export function plansForCall(input: CallPlansInput): Promise<Map<string, PlanDetail>> {
	const owner = input.storage.space(input.spaceId).meta()?.state.owner
	const named = namedAccountOf(input.body)
	const ids = [input.create ? input.caller : undefined, owner, named].filter(
		(id): id is string => id !== undefined,
	)
	return resolvePlans(input.source, ids, input.now)
}
