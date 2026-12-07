import { checkDeletionNotice, validateDeletion } from "@trajectonomics/sync-core"
import { allEntries } from "./entries"
import type { SpaceView } from "./gate"
import { roleEffects } from "./membership"
import {
	badRequest,
	type CoreRequest,
	type Deps,
	type Effect,
	type Outcome,
	outcomeOf,
	rejected,
	reply,
} from "./request"

/** `DELETE /v1/spaces/{id}`: the owner's signed notice at the head. The space's data goes; its log and the notice stay. */
export function removeSpace(view: SpaceView, request: CoreRequest, deps: Deps): Outcome {
	const parsed = validateDeletion(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { notice } = parsed.value
	const { store, meta } = view
	const check = checkDeletionNotice(notice, allEntries(store), { spaceId: meta.space_id })
	if (!check.ok) return outcomeOf(rejected(check.problem))
	store.deleteSpace({ kind: "deleted", at: deps.now, notice })
	const effects: Effect[] = [
		...roleEffects(meta.space_id, meta.state.members, []),
		{ kind: "closed", space_id: meta.space_id },
	]
	return outcomeOf(reply(200, { deleted: true }), effects)
}
