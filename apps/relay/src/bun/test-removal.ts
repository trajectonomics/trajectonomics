import {
	drawBytes,
	entryHash,
	envelopesHash,
	keyCommit,
	type LogEntry,
	type Random,
	sealEnvelope,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"
import type { Api } from "./test-api"
import { appendEntry, type Owner } from "./test-membership"
import { type Space, wireEnvelopes } from "./test-sync"

/** The owner removes `account` at epoch 2, with fresh keys sealed to the owner alone. Returns the entry. */
export async function removeMember(
	api: Api,
	space: Space,
	owner: Owner,
	account: string,
	previous: LogEntry,
	random: Random,
): Promise<LogEntry> {
	const spaceKey = drawBytes(random, 32)
	const indexKey = drawBytes(random, 32)
	const sealed = await sealEnvelope({
		recipientPublicKey: owner.identity.x25519Public,
		recipientId: owner.account,
		spaceId: space.bytes,
		epoch: 2,
		spaceKey,
		indexKey,
		random,
	})
	const envelopes = [{ recipient: owner.account, epoch: 2, sealed }]
	const entry = signEntry({
		entry: {
			space_id: space.id,
			n: previous.n + 1,
			prev_hash: toHex(entryHash(previous)),
			author: owner.account,
			kind: "remove",
			body: { account_id: account },
			epoch: 2,
			key_commit: toHex(keyCommit({ spaceId: space.bytes, epoch: 2, spaceKey, indexKey })),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: owner.identity.ed25519Seed,
	})
	await appendEntry(api, space, entry, wireEnvelopes(envelopes))
	return entry
}
