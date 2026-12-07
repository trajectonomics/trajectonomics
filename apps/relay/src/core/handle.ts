import { accountMe, putKeys } from "./account"
import { createSpace } from "./create"
import { removeSpace } from "./delete"
import { type Access, gate, type SpaceView } from "./gate"
import { historyChanges } from "./history"
import { liveSocket } from "./live"
import { appendEntry, readLog } from "./log"
import type { SpaceStore } from "./ports"
import { pullChanges } from "./pull"
import { pushChanges } from "./push"
import { type CoreRequest, type Deps, type Outcome, outcomeOf } from "./request"
import { routeOf, type SpaceOp, type Target } from "./route"

/** Who may make each space call (relay ADR 0001, decision 4). */
const ACCESS: Record<SpaceOp, Access> = {
	"log-read": "ever",
	"log-append": "any",
	pull: ["owner", "admin", "writer", "reader"],
	live: ["owner", "admin", "writer", "reader"],
	push: ["owner", "admin", "writer"],
	history: ["owner", "admin"],
	delete: ["owner"],
}

const CALLS: Record<SpaceOp, (view: SpaceView, request: CoreRequest, deps: Deps) => Outcome> = {
	"log-read": readLog,
	"log-append": appendEntry,
	pull: pullChanges,
	live: liveSocket,
	push: pushChanges,
	history: historyChanges,
	delete: removeSpace,
}

/**
 * The protocol's entry point: route, then gate, then the call's handler. Synchronous and
 * deterministic: the same request over the same storage always gives the same outcome.
 */
export function handle(request: CoreRequest, deps: Deps): Outcome {
	const routed = routeOf(request)
	if ("response" in routed) return outcomeOf(routed.response)
	const { target } = routed
	return dispatch(target, request, deps)
}

function dispatch(target: Target, request: CoreRequest, deps: Deps): Outcome {
	switch (target.kind) {
		case "me":
			return accountMe(deps)
		case "keys":
			return putKeys(request.body, deps)
		case "create":
			return createSpace(request.body, deps)
		case "space":
			return spaceCall(target.spaceId, target.op, request, deps)
	}
}

/** Runs a space call and stamps `Sync-Generation` on its answer, once the space is found and not deleted or lapsed. */
function spaceCall(spaceId: string, op: SpaceOp, request: CoreRequest, deps: Deps): Outcome {
	const store = deps.storage.space(spaceId)
	const admitted = gate(deps, spaceId, ACCESS[op])
	const outcome =
		"response" in admitted ? outcomeOf(admitted.response) : CALLS[op](admitted.view, request, deps)
	return stamp(outcome, store)
}

/** A `404` is never stamped, so a stranger learns nothing from the header (relay ADR 0001, decision 5). */
function stamp(outcome: Outcome, store: SpaceStore): Outcome {
	const meta = store.meta()
	if (meta === undefined || store.tombstone() !== undefined) return outcome
	if (outcome.response.status === 404) return outcome
	return {
		...outcome,
		response: {
			...outcome.response,
			headers: { ...outcome.response.headers, "Sync-Generation": meta.generation },
		},
	}
}
