import {
	type LogEntry,
	type PulledChange,
	type PushAccepted,
	type PushChange,
	toHex,
} from "@trajectonomics/sync-core"
import type { RelayClient } from "../relay/client"
import type { LogEnvelope } from "../relay/log-calls"
import type { RelayReply } from "../relay/transport"
import { logParts } from "./member-relay-log.test-support"
import { refusedOf } from "./member-relay-refused.test-support"
import { ownedRelay, reply } from "./share-fixtures.test-support"

export type RelayModes = {
	staleFirst: boolean
	causeRefusedFirst: boolean
	refuseCause: boolean
	failCauseAfterFirstBatch: boolean
}

/** An in-memory relay for a membership fixture: it keeps each blind id's current change, as the real relay does. */
export type RelayPack = {
	readonly relay: RelayClient
	readonly store: Map<string, PulledChange>
	readonly accepted: PushChange[][]
	spaceId: string
	readonly mode: RelayModes
	seed(change: Omit<PulledChange, "seq">): PulledChange
}

type PushOutcome = Promise<RelayReply<PushAccepted>>

/** A relay pack whose accepted pushes replace each blind id's change under this device's account (`local`). */

export function relayPack(parts: Partial<RelayClient> = {}): RelayPack {
	let seq = 0
	const logs = new Map<string, LogEntry[]>()
	const envelopes = new Map<string, LogEnvelope[]>()
	const pack: RelayPack = {
		store: new Map(),
		accepted: [],
		spaceId: "",
		mode: {
			staleFirst: false,
			causeRefusedFirst: false,
			refuseCause: false,
			failCauseAfterFirstBatch: false,
		},
		seed: (change) => {
			const stored = { ...change, seq: ++seq }
			pack.store.set(toHex(change.blind_id), stored)
			return stored
		},
		relay: ownedRelay({
			...logParts(logs, envelopes),
			pull: async (id, cursor, limit) => {
				if (id !== pack.spaceId) return reply({ changes: [], cursor: 0, more: false })
				const all = [...pack.store.values()]
					.filter((change) => change.seq > cursor)
					.sort((a, b) => a.seq - b.seq)
				const page = all.slice(0, limit)
				return reply({
					changes: page,
					cursor: page.at(-1)?.seq ?? cursor,
					more: all.length > limit,
				})
			},
			push: async (_id, changes): PushOutcome => {
				const refusedReply = refusedOf(pack, changes, () => ++seq)
				if (refusedReply !== undefined) return refusedReply
				const seqs: number[] = []
				for (const change of changes) {
					const stored: PulledChange = {
						seq: ++seq,
						blind_id: change.blind_id,
						epoch: change.epoch,
						author: "local",
						log_head: change.log_head,
						ciphertext: change.ciphertext,
						signature: change.signature,
						...(change.cause === undefined ? {} : { cause: change.cause }),
					}
					pack.store.set(toHex(change.blind_id), stored)
					seqs.push(stored.seq)
				}
				pack.accepted.push([...changes])
				return reply({ seqs })
			},
			...parts,
		}),
	}
	return pack
}
