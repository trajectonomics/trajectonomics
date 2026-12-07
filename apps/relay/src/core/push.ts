import { type PushChange, toBase64url, toHex, validatePush } from "@trajectonomics/sync-core"
import { causesOf } from "./cause"
import type { SpaceView } from "./gate"
import type { StoredChange } from "./ports"
import { changeProblem, duplicateOf, staleIdsOf } from "./push-checks"
import { limitRefusal } from "./push-limits"
import { minuteOf } from "./rate"
import {
	badRequest,
	type CoreRequest,
	type Deps,
	type Effect,
	type Outcome,
	outcomeOf,
	refuse,
	reply,
} from "./request"

/** `POST /v1/spaces/{id}/push`: every change of the batch, or none. The checks run in the order of relay ADR 0001, decision 6. */
export function pushChanges(view: SpaceView, request: CoreRequest, deps: Deps): Outcome {
	const parsed = validatePush(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const changes = parsed.value.changes
	const duplicate = duplicateOf(changes)
	if (duplicate !== undefined) {
		return outcomeOf(refuse(400, "duplicate-record", { blind_id: duplicate }))
	}
	const problem = changeProblem(changes, view, deps)
	if (problem !== undefined) return outcomeOf(problem)
	const stale = staleIdsOf(changes, view.store)
	if (stale.length > 0) return outcomeOf({ status: 409, body: { stale } })
	const causes = causesOf(changes, view, deps)
	if ("status" in causes) return outcomeOf(causes)
	const limited = limitRefusal(changes, causes, view, deps)
	if (limited !== undefined) return outcomeOf(limited)
	const stored = storedOf(changes, view, deps)
	view.store.writeChanges(stored, deps.now)
	const counted = causes.exempt.filter((exempt) => !exempt).length
	if (counted > 0) view.store.addRate(deps.caller, minuteOf(deps.now), counted)
	return outcomeOf(reply(200, { seqs: stored.map((change) => change.seq) }), movedOf(stored, view))
}

/** The changes as the store keeps them, with consecutive `seq`s after the space's last one. */
function storedOf(changes: readonly PushChange[], view: SpaceView, deps: Deps): StoredChange[] {
	return changes.map((change, index) => ({
		seq: view.meta.seq + index + 1,
		blind_id: toBase64url(change.blind_id),
		epoch: change.epoch,
		author: deps.caller,
		log_head: toHex(change.log_head),
		ciphertext: change.ciphertext,
		signature: change.signature,
		...(change.cause === undefined ? {} : { cause: change.cause }),
		received_at: deps.now,
	}))
}

function movedOf(stored: readonly StoredChange[], view: SpaceView): Effect[] {
	const last = stored.at(-1)
	return last === undefined ? [] : [{ kind: "moved", space_id: view.meta.space_id, seq: last.seq }]
}
