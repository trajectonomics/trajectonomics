import { type Envelope, type LogEntry, toBase64url } from "@trajectonomics/sync-core"
import type { Reply, Request } from "./relay"
import { decodeWire, encodeWire } from "./wire"
import type { SpaceSpec, World } from "./world"

/**
 * Creates every space of the world through the relay's own calls, in log order (ADR 0004): the genesis
 * as its owner (`POST /v1/spaces`), each later entry as its author (`POST …/log`). Returns each space's
 * `Sync-Generation`, from its genesis answer. Any answer other than 201 or 200 throws.
 */
export function setUpSpaces(send: (request: Request) => Reply, world: World): string[] {
	return world.spaces.map((space) => {
		const created = postEntry(send, space, 0)
		for (let n = 1; n < space.log.length; n++) postEntry(send, space, n)
		return generationOf(created)
	})
}

function postEntry(send: (request: Request) => Reply, space: SpaceSpec, n: number): Reply {
	const entry = space.log[n] as LogEntry
	const envelopes = (space.envelopes[n] ?? []).map(wireEnvelope)
	const body = copyOf({ entry, envelopes })
	const path = n === 0 ? "/v1/spaces" : `/v1/spaces/${space.spaceId}/log`
	const reply = send({
		id: `setup.${space.index}.${n}`,
		author: entry.author,
		method: "POST",
		path,
		query: {},
		body,
	})
	if (reply.status !== 201 && reply.status !== 200) {
		throw new Error(`space ${space.index}, entry ${n}: the relay answered ${reply.status}`)
	}
	return reply
}

/** An envelope in the wire's form: its sealed bytes in base64url. */
function wireEnvelope(envelope: Envelope): Record<string, unknown> {
	return {
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}
}

function generationOf(reply: Reply): string {
	const body = reply.body as { readonly generation?: unknown }
	if (typeof body.generation !== "string") throw new Error("the genesis answer has no generation")
	return body.generation
}

/** A copy made through the wire's text, so the relay keeps no object the world holds (wire.ts). */
const copyOf = (value: unknown): unknown => decodeWire(encodeWire(value))
