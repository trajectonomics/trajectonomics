import type { SpaceView } from "./gate"
import { type Outcome, outcomeOf, reply } from "./request"

/** `GET /v1/spaces/{id}/live`: the adapter upgrades the socket and sends `{seq}` or `{n}` as the space moves on. */
export function liveSocket(view: SpaceView): Outcome {
	return outcomeOf(reply(200), [{ kind: "subscribe", space_id: view.meta.space_id }])
}
