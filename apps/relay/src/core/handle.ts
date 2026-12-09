import { memberOf } from "@trajectonomics/sync-core"
import { accountMe, putKeys } from "./account"
import { createSpace } from "./create"
import { removeSpace } from "./delete"
import { everMember } from "./entries"
import { type Access, type Gated, gate, inviteGate, type SpaceView } from "./gate"
import { historyChanges } from "./history"
import { createInvite, deleteInvite, listInvites } from "./invites"
import { clearJoin, joinStatus, requestJoin } from "./join"
import { liveSocket } from "./live"
import { appendEntry, readLog } from "./log"
import type { SpaceStore } from "./ports"
import { pullChanges } from "./pull"
import { pushChanges } from "./push"
import { type CoreRequest, type Deps, type Outcome, outcomeOf } from "./request"
import { routeOf, type SpaceOp, type Target } from "./route"

type SpaceTarget = Extract<Target, { readonly kind: "space" }>

/** The join calls, which anyone may make on a live invite (root ADR 0010, decision 4): `inviteGate` admits them. */
type JoinOp = "join-request" | "join-status"

/** Who may make each other space call (relay ADR 0001, decision 4; root ADR 0010, decision 4). */
const ACCESS: Record<Exclude<SpaceOp, JoinOp>, Access> = {
	"log-read": "ever",
	"log-append": "any",
	pull: ["owner", "admin", "writer", "reader"],
	live: ["owner", "admin", "writer", "reader"],
	push: ["owner", "admin", "writer"],
	history: ["owner", "admin"],
	delete: ["owner"],
	"invite-create": ["owner", "admin"],
	"invite-list": ["owner", "admin"],
	"invite-delete": ["owner", "admin"],
	"join-clear": ["owner", "admin"],
}

/** One space call. The invite id is the one its route names; only the calls on an invite read it. */
type Call = (view: SpaceView, request: CoreRequest, deps: Deps, inviteId: string) => Outcome

const CALLS: Record<SpaceOp, Call> = {
	"log-read": readLog,
	"log-append": appendEntry,
	pull: pullChanges,
	live: liveSocket,
	push: pushChanges,
	history: historyChanges,
	delete: removeSpace,
	"invite-create": createInvite,
	"invite-list": listInvites,
	"invite-delete": deleteInvite,
	"join-request": requestJoin,
	"join-status": joinStatus,
	"join-clear": clearJoin,
}

/**
 * The protocol's entry point: route, then gate, then the call's handler. Synchronous and deterministic: the same
 * request over the same storage always gives the same outcome.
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
			return spaceCall(target, request, deps)
	}
}

/** Runs a space call and stamps `Sync-Generation` on its answer, once the space is found and not deleted or lapsed. */
function spaceCall(target: SpaceTarget, request: CoreRequest, deps: Deps): Outcome {
	const store = deps.storage.space(target.spaceId)
	const admitted = admit(target, deps)
	// Only the invite calls read the id, and their route always names one. An empty id matches no stored invite.
	const outcome =
		"response" in admitted
			? outcomeOf(admitted.response)
			: CALLS[target.op](admitted.view, request, deps, target.inviteId ?? "")
	return stamp(outcome, store, deps.caller)
}

/** A join call is admitted by its invite; every other call by its roles. */
function admit(target: SpaceTarget, deps: Deps): Gated {
	const inviteId = target.inviteId ?? ""
	if (isJoin(target.op)) return inviteGate(deps, target.spaceId, inviteId)
	return gate(deps, target.spaceId, ACCESS[target.op])
}

function isJoin(op: SpaceOp): op is JoinOp {
	return op === "join-request" || op === "join-status"
}

/**
 * A `404` is never stamped, and neither is an answer to a caller who was never a member, so a stranger learns nothing
 * from the header (relay ADR 0001, decision 5). A member at the head or a former member is stamped.
 */
function stamp(outcome: Outcome, store: SpaceStore, caller: string): Outcome {
	const meta = store.meta()
	if (meta === undefined || store.tombstone() !== undefined) return outcome
	if (outcome.response.status === 404) return outcome
	if (memberOf(meta.state, caller) === undefined && !everMember(store, caller)) return outcome
	return {
		...outcome,
		response: {
			...outcome.response,
			headers: { ...outcome.response.headers, "Sync-Generation": meta.generation },
		},
	}
}
