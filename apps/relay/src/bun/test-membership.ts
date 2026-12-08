import {
	entryHash,
	envelopesHash,
	type Identity,
	type LogEntry,
	type Random,
	sealEnvelope,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"
import type { Api } from "./test-api"
import { publicKeysOf, type Space, wireEnvelopes } from "./test-sync"

/** The owner who signs a membership entry: its account and its device. */
export type Owner = { readonly account: string; readonly identity: Identity }

/** A member the owner adds: its account and its device. */
export type Member = { readonly account: string; readonly identity: Identity }

/** The owner adds `member` at the entry after `previous`, sealed to them at epoch 1. Returns the entry. */
export async function addMember(
	api: Api,
	space: Space,
	owner: Owner,
	member: Member,
	role: string,
	random: Random,
	previous: LogEntry = space.genesis,
): Promise<LogEntry> {
	const sealed = await sealEnvelope({
		recipientPublicKey: member.identity.x25519Public,
		recipientId: member.account,
		spaceId: space.bytes,
		epoch: 1,
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		random,
	})
	const envelopes = [{ recipient: member.account, epoch: 1, sealed }]
	const entry = signEntry({
		entry: {
			space_id: space.id,
			n: previous.n + 1,
			prev_hash: toHex(entryHash(previous)),
			author: owner.account,
			kind: "add",
			body: {
				account_id: member.account,
				history: "all",
				public_keys: publicKeysOf(member.identity),
				role,
			},
			epoch: 1,
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: owner.identity.ed25519Seed,
	})
	await appendEntry(api, space, entry, wireEnvelopes(envelopes))
	return entry
}

export async function appendEntry(
	api: Api,
	space: Space,
	entry: LogEntry,
	envelopes: ReturnType<typeof wireEnvelopes>,
): Promise<void> {
	const reply = await api.call("POST", `/v1/spaces/${space.id}/log`, { entry, envelopes })
	if (reply.status !== 200) throw new Error(`log append answered ${reply.status}`)
}
