import { type FieldValue, formatClock } from "@trajectonomics/sync-core"
import { BASE_MS } from "./constants"
import { signedChange } from "./fixture"
import type { Reply } from "./relay"
import { handleRelay } from "./relay-answer"
import type { Sim } from "./sim-types"

/** Test support: calls on a run's relay as a device would make them, at the run's tick. The id is fixed: no test reads it back. */

/** One request on a space of the run, as the account at `author` (its index), on `op` (push, pull or log). */
export function callRelay(
	sim: Sim,
	input: {
		readonly space?: number
		readonly author?: number
		readonly method: string
		readonly op: string
		readonly body?: unknown
		readonly query?: Readonly<Record<string, string>>
	},
): Reply {
	const spaceId = sim.world.spaces[input.space ?? 0]?.spaceId ?? ""
	return handleRelay(
		sim.relay,
		{
			id: "test",
			author: sim.world.accounts[input.author ?? 0]?.id ?? "",
			method: input.method,
			path: `/v1/spaces/${spaceId}/${input.op}`,
			query: input.query ?? {},
			body: input.body,
		},
		sim.tick,
	)
}

/**
 * A push of one change to record `id` in space 0 by account 0, at `baseSeq`, with the ciphertext if
 * given. Returns the relay's answer and the wire change it sent.
 */
export function pushRecord(
	sim: Sim,
	id: string,
	baseSeq: number,
	ciphertext?: Uint8Array,
): { readonly reply: Reply; readonly wire: Record<string, unknown> } {
	const options = ciphertext === undefined ? { baseSeq } : { baseSeq, ciphertext }
	const change = signedChange(sim, 0, 0, record(id), options)
	const reply = callRelay(sim, { method: "POST", op: "push", body: { changes: [change.wire] } })
	return { reply, wire: change.wire }
}

/** A note with a body, its clock fixed so the record is the same on every call. */
export function record(id: string): {
	readonly type: string
	readonly id: string
	readonly fields: Record<string, FieldValue>
} {
	const clock = formatClock({ ms: BASE_MS + 60_000, counter: 0, device: "0123456789abcdef" })
	return { type: "note", id, fields: { body: ["hello", clock] } }
}
