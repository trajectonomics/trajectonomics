import {
	type PullResponse,
	type PushAccepted,
	type PushChange,
	validatePull,
	validatePullResponse,
	validatePush,
} from "@trajectonomics/sync-core"
import { call, decoderOf, spacePath } from "./call"
import { changeToWire } from "./encode"
import { pushedReplySchema } from "./replies"
import { decodedOf, refusedBeforeSend } from "./reply"
import type { RelayReply, Transport } from "./transport"

/** `POST /v1/spaces/{id}/pull`: up to `limit` changes after `cursor`, each checked against sync-core's wire rules. */
export async function pull(
	transport: Transport,
	spaceId: string,
	cursor: number,
	limit: number,
): Promise<RelayReply<PullResponse>> {
	const request = { cursor, limit }
	const checked = validatePull(request)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(transport, "POST", `${spacePath(spaceId)}/pull`, request, (json) =>
		decodedOf(validatePullResponse(json)),
	)
}

/** `POST /v1/spaces/{id}/push`: the changes, validated before they are sent; the relay accepts all of them or none. */
export async function push(
	transport: Transport,
	spaceId: string,
	changes: readonly PushChange[],
): Promise<RelayReply<PushAccepted>> {
	const body = { changes: changes.map(changeToWire) }
	const checked = validatePush(body)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(transport, "POST", `${spacePath(spaceId)}/push`, body, decoderOf(pushedReplySchema))
}
