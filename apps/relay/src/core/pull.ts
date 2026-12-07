import { validatePull } from "@trajectonomics/sync-core"
import { changeOut } from "./encode"
import type { SpaceView } from "./gate"
import { badRequest, type CoreRequest, type Outcome, outcomeOf, reply } from "./request"

/** `POST /v1/spaces/{id}/pull`: a page of current changes after `cursor`, in `seq` order. */
export function pullChanges(view: SpaceView, request: CoreRequest): Outcome {
	const parsed = validatePull(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { cursor, limit } = parsed.value
	const rows = view.store.changesAfter(cursor, limit + 1)
	const page = rows.slice(0, limit)
	return outcomeOf(
		reply(200, {
			changes: page.map(changeOut),
			cursor: page.at(-1)?.seq ?? cursor,
			more: rows.length > limit,
		}),
	)
}
