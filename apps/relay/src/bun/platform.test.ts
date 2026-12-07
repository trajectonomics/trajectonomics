import { afterAll, expect, test } from "bun:test"
import {
	drawBytes,
	entryHash,
	envelopesHash,
	type Identity,
	keyCommit,
	makeAccountRootKey,
	makeIdentity,
	type Random,
	sealEnvelope,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { configFrom } from "./config"
import { startRelay } from "./server"
import { type Api, apiAt, openLive } from "./test-api"
import { startTestIssuer, type TestIssuer } from "./test-jwks"
import { openChange, openSpaceKeys } from "./test-open"
import { changeFor, type LogReply, type Plain, type WireChange } from "./test-records"
import { bundleFor, createSpace, publicKeysOf, type Space, wireEnvelopes } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const AUDIENCE = "https://sync.test"
const MARKER = "PLAINTEXT-MARKER-954"

function platformConfig(issuer: TestIssuer) {
	const config = configFrom({
		RELAY_AUTH: "platform",
		RELAY_DATA: makeTempDir(),
		RELAY_PORT: "0",
		RELAY_ISSUER: issuer.issuer,
		RELAY_AUDIENCE: AUDIENCE,
	})
	if (!config.ok) throw new Error(config.errors.join("; "))
	return config.config
}

/** Ana adds ben as a writer at entry 1, sealed to him at epoch 1. Returns the entry Ana signed. */
async function addBen(
	ana: Api,
	space: Space,
	identityAna: Identity,
	identityBen: Identity,
	random: Random,
) {
	const benSealed = await sealEnvelope({
		recipientPublicKey: identityBen.x25519Public,
		recipientId: "acc-ben",
		spaceId: space.bytes,
		epoch: 1,
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		random,
	})
	const envelopes = [{ recipient: "acc-ben", epoch: 1, sealed: benSealed }]
	const add = signEntry({
		entry: {
			space_id: space.id,
			n: 1,
			prev_hash: toHex(entryHash(space.genesis)),
			author: "acc-ana",
			kind: "add",
			body: {
				account_id: "acc-ben",
				history: "all",
				public_keys: publicKeysOf(identityBen),
				role: "writer",
			},
			epoch: 1,
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: identityAna.ed25519Seed,
	})
	const appended = await ana.call("POST", `/v1/spaces/${space.id}/log`, {
		entry: add,
		envelopes: wireEnvelopes(envelopes),
	})
	expect(appended.status).toBe(200)
	return add
}

test("platform mode: an owner adds a writer account, which reads the space with its own token", async () => {
	const issuer = await startTestIssuer()
	const relay = await startRelay(platformConfig(issuer))
	try {
		const tokenAna = await issuer.sign("acc-ana", { audience: AUDIENCE })
		const tokenBen = await issuer.sign("acc-ben", { audience: AUDIENCE })
		const ana = apiAt(relay.url, tokenAna)
		const ben = apiAt(relay.url, tokenBen)
		const random = counterRandom("platform draws")
		const identityAna = makeIdentity(counterRandom("ana device"))
		const identityBen = makeIdentity(counterRandom("ben device"))
		const ark = makeAccountRootKey(counterRandom("ana ark"))
		expect(
			(await ana.call("PUT", "/v1/me/keys", bundleFor(identityAna, "acc-ana", ark, random))).status,
		).toBe(200)
		const space = await createSpace(ana, "acc-ana", identityAna, random)
		const plain: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} for ben` } }
		const sealed = changeFor(space, { identity: identityAna, account: "acc-ana" }, plain, 0, random)
		expect(
			(await ana.call("POST", `/v1/spaces/${space.id}/push`, { changes: [sealed.wire] })).status,
		).toBe(200)
		await addBen(ana, space, identityAna, identityBen, random)

		const me = await ben.call<{ spaces: { space_id: string; role: string }[] }>("GET", "/v1/me")
		expect(me.body.spaces).toEqual([{ space_id: space.id, role: "writer" }])
		const log = (await ben.call<LogReply>("GET", `/v1/spaces/${space.id}/log`)).body
		const keys = await openSpaceKeys(log, identityBen, "acc-ben", space.bytes)
		const pulled = await ben.call<{ changes: WireChange[] }>(
			"POST",
			`/v1/spaces/${space.id}/pull`,
			{
				cursor: 0,
				limit: 100,
			},
		)
		expect(
			pulled.body.changes.map(
				(change) => openChange({ bytes: space.bytes, ...keys }, change).fields,
			),
		).toEqual([plain.fields])

		const stranger = apiAt(
			relay.url,
			await issuer.sign("acc-ben", { audience: "https://other.test" }),
		)
		expect((await stranger.call("GET", "/v1/me")).status).toBe(401)
	} finally {
		await relay.stop()
		issuer.stop()
	}
})

test("platform mode: removing a member closes that member's open socket with 4410", async () => {
	const issuer = await startTestIssuer()
	const relay = await startRelay(platformConfig(issuer))
	try {
		const tokenAna = await issuer.sign("acc-ana", { audience: AUDIENCE })
		const tokenBen = await issuer.sign("acc-ben", { audience: AUDIENCE })
		const ana = apiAt(relay.url, tokenAna)
		const random = counterRandom("removal draws")
		const identityAna = makeIdentity(counterRandom("removal ana device"))
		const identityBen = makeIdentity(counterRandom("removal ben device"))
		const ark = makeAccountRootKey(counterRandom("removal ana ark"))
		await ana.call("PUT", "/v1/me/keys", bundleFor(identityAna, "acc-ana", ark, random))
		const space = await createSpace(ana, "acc-ana", identityAna, random)
		const add = await addBen(ana, space, identityAna, identityBen, random)

		const live = await openLive(
			`${relay.url.replace("http", "ws")}/v1/spaces/${space.id}/live`,
			tokenBen,
		)
		const spaceKey = drawBytes(random, 32)
		const indexKey = drawBytes(random, 32)
		const sealed = await sealEnvelope({
			recipientPublicKey: identityAna.x25519Public,
			recipientId: "acc-ana",
			spaceId: space.bytes,
			epoch: 2,
			spaceKey,
			indexKey,
			random,
		})
		const envelopes = [{ recipient: "acc-ana", epoch: 2, sealed }]
		const remove = signEntry({
			entry: {
				space_id: space.id,
				n: 2,
				prev_hash: toHex(entryHash(add)),
				author: "acc-ana",
				kind: "remove",
				body: { account_id: "acc-ben" },
				epoch: 2,
				key_commit: toHex(keyCommit({ spaceId: space.bytes, epoch: 2, spaceKey, indexKey })),
				envelopes_hash: toHex(envelopesHash(envelopes)),
			},
			ed25519Seed: identityAna.ed25519Seed,
		})
		const removed = await ana.call("POST", `/v1/spaces/${space.id}/log`, {
			entry: remove,
			envelopes: wireEnvelopes(envelopes),
		})
		expect(removed.status).toBe(200)
		expect(await live.closed).toBe(4410)
	} finally {
		await relay.stop()
		issuer.stop()
	}
})
