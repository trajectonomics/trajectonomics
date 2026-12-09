import { entryHash, type InviteListing, type LogEntry, toHex } from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import type { RelayClient } from "../relay/client"
import type { RelayReply } from "../relay/transport"
import { stubRelay } from "./relay-stubs-testing"
import { GENERATION } from "./session-testing"

/** A successful relay reply carrying `body`, as the stub relays answer. */
export function reply<T>(body: T): RelayReply<T> {
	return { ok: true, status: 200, body, generation: GENERATION }
}

/**
 * A relay that keeps each space's log in memory: a genesis is stored when it is created, an append extends it, and a read
 * returns the entries after the cursor. Its invite routes answer from `parts`, and the rest answer as an empty space does.
 */
export function ownedRelay(parts: Partial<RelayClient> = {}): RelayClient {
	const logs = new Map<string, LogEntry[]>()
	return stubRelay({
		me: async () =>
			reply({
				account_id: "local",
				generation: GENERATION,
				keys: null,
				keys_held: false,
				spaces: [],
			}),
		createSpace: async (entry) => {
			logs.set(entry.space_id, [entry])
			return reply({ generation: GENERATION })
		},
		readLog: async (spaceId, after) =>
			reply({
				entries: (logs.get(spaceId) ?? []).filter(
					(entry) => after === undefined || entry.n > after,
				),
				envelopes: [],
				more: false,
			}),
		appendLog: async (spaceId, entry) => {
			logs.set(spaceId, [...(logs.get(spaceId) ?? []), entry])
			return reply({ n: entry.n, head: toHex(entryHash(entry)) })
		},
		pull: async () => reply({ changes: [], cursor: 0, more: false }),
		push: async (_spaceId, changes) => reply({ seqs: changes.map((_, index) => index + 1) }),
		createInvite: async (_spaceId, body) =>
			reply({ invite_id: body.invite_id, expires_at: body.expires_at }),
		listInvites: async () => reply({ invites: [] }),
		deleteInvite: async () => reply({ deleted: true as const }),
		deleteJoin: async () => reply({ deleted: true as const }),
		...parts,
	})
}

/** A join request's keys: two random 32-byte keys, in lowercase hex, as a real invitee would send. */
export function randomKeysHex(): { readonly x25519: string; readonly ed25519: string } {
	return { x25519: toHex(cryptoRandom(32)), ed25519: toHex(cryptoRandom(32)) }
}

/** A listing that holds one request, as the relay's `GET …/invites` shows an invite with its request waiting. */
export function listingOf(
	inviteId: string,
	expiresAt: number,
	request: InviteListing["request"],
): InviteListing {
	return {
		invite_id: inviteId,
		role: "reader",
		expires_at: expiresAt,
		created_by: "local",
		request,
	}
}
