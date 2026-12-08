import { beforeAll, describe, expect, it } from "bun:test"
import {
	envelopesHash,
	fromHex,
	keyCommit,
	makeIdentity,
	openEnvelope,
	replayLog,
	toHex,
	verifyEntry,
} from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import { newPersonalSpace, type PersonalSpace } from "./space"

const ACCOUNT = "space-owner"

describe("personal space", () => {
	const identity = makeIdentity(cryptoRandom)
	let space: PersonalSpace

	beforeAll(async () => {
		space = await newPersonalSpace({ accountId: ACCOUNT, identity, random: cryptoRandom })
	})

	it("starts with a genesis entry at epoch 1, signed by the account, that replays as a valid log", () => {
		expect(space.genesis).toMatchObject({ n: 0, kind: "genesis", epoch: 1, author: ACCOUNT })
		expect(space.genesis.space_id).toBe(space.spaceId)
		expect(space.spaceId).toMatch(/^[0-9a-f]{32}$/)
		expect(verifyEntry({ entry: space.genesis, publicKey: identity.ed25519Public })).toBe(true)
		expect(replayLog([space.genesis], { spaceId: space.genesis.space_id }).ok).toBe(true)
	})

	it("commits in its genesis to the keys it holds, and hashes its envelopes into it", () => {
		const commit = keyCommit({
			spaceId: fromHex(space.spaceId),
			epoch: 1,
			spaceKey: space.spaceKey,
			indexKey: space.indexKey,
		})
		expect(space.genesis.key_commit).toBe(toHex(commit))
		expect(space.genesis.envelopes_hash).toBe(toHex(envelopesHash(space.envelopes)))
	})

	it("seals the epoch-1 keys to the account's identity, which opens them", async () => {
		const [envelope] = space.envelopes
		if (envelope === undefined || space.genesis.key_commit === undefined) {
			throw new Error("the space has no envelope or no commitment")
		}
		const opened = await openEnvelope({
			recipientPrivateKey: identity.x25519Private,
			recipientId: ACCOUNT,
			spaceId: fromHex(space.spaceId),
			epoch: 1,
			envelope: envelope.sealed,
			expectedCommit: fromHex(space.genesis.key_commit),
		})
		expect(toHex(opened.spaceKey)).toBe(toHex(space.spaceKey))
		expect(toHex(opened.indexKey)).toBe(toHex(space.indexKey))
	})
})
