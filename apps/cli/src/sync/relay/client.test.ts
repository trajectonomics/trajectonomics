import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
	encryptRecord,
	entryHash,
	fromHex,
	type Identity,
	type PushChange,
	signChange,
	signKeyBundle,
	toHex,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { type AccountKeys, createAccountKeys } from "../keys/account-keys"
import { newPersonalSpace, type PersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { type RelayClient, relayClient } from "./client"
import { startTestRelay, type TestRelay } from "./test-relay"

/** The one account a none-mode relay serves: its `RELAY_ACCOUNT`, `local` by default. The relay refuses a bundle or a genesis that names another account. */
const ACCOUNT = "local"
const PASSWORD = "Ocelot-Harbor-Quill-9162"
const ENTITY = "00000000-0000-7000-8000-000000000001"
const CLOCK = `${"0".repeat(31)}1`

/** One record, encrypted under the epoch-1 keys and signed by the account, as a push carries it. */
function pushChange(
	space: PersonalSpace,
	identity: Identity,
	baseSeq: number,
	name: string,
): PushChange {
	const spaceId = fromHex(space.spaceId)
	const sealed = encryptRecord({
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		spaceId,
		epoch: 1,
		type: "ledger.entity",
		id: ENTITY,
		fields: { name: [name, CLOCK] },
		device: "device",
		random: cryptoRandom,
	})
	const logHead = entryHash(space.genesis)
	const signature = signChange({
		ed25519Seed: identity.ed25519Seed,
		spaceId,
		author: ACCOUNT,
		epoch: 1,
		logHead,
		blindId: sealed.blindId,
		ciphertext: sealed.ciphertext,
		cause: undefined,
	})
	return {
		blind_id: sealed.blindId,
		base_seq: baseSeq,
		epoch: 1,
		log_head: logHead,
		ciphertext: sealed.ciphertext,
		signature,
	}
}

/** An origin nothing listens on: its port was free a moment ago, and no relay has taken it since. */
async function closedOrigin(): Promise<string> {
	const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") })
	const origin = `http://127.0.0.1:${server.port}`
	await server.stop(true)
	return origin
}

describe("relay client against the repository's relay", () => {
	let relay: TestRelay | undefined
	let client: RelayClient
	let keys: AccountKeys
	let space: PersonalSpace
	let spaceGeneration: string | null = null

	beforeAll(async () => {
		relay = await startTestRelay()
		client = relayClient({ origin: relay.origin })
		const made = await createAccountKeys({
			password: PASSWORD,
			accountId: ACCOUNT,
			random: cryptoRandom,
		})
		if (isAppError(made)) throw new Error("the keys did not make")
		keys = made
	}, 120_000)

	afterAll(async () => {
		await relay?.stop()
	})

	it("answers me with the account, no generation and no keys before any are put", async () => {
		expect(await client.me()).toMatchObject({
			ok: true,
			status: 200,
			body: { account_id: ACCOUNT, generation: null, keys: null, keys_held: false, spaces: [] },
		})
	})

	it("puts the signed key bundle, and answers a repeat of the same bytes with 200", async () => {
		expect(await client.putKeys(keys.bundle)).toMatchObject({
			ok: true,
			status: 200,
			body: { version: 1 },
		})
		expect(await client.putKeys(keys.bundle)).toMatchObject({
			ok: true,
			status: 200,
			body: { version: 1 },
		})
	})

	it("refuses other bytes at the same version with 409 stale-version", async () => {
		const { signature: _signature, ...unsigned } = keys.bundle
		const reordered = signKeyBundle({
			bundle: { ...unsigned, wraps: [...unsigned.wraps].reverse() },
			ed25519Seed: keys.identity.ed25519Seed,
		})
		expect(await client.putKeys(reordered)).toMatchObject({
			ok: false,
			code: "sync_relay_refused",
			status: 409,
			error: "stale-version",
			detail: { version: 1 },
		})
	})

	it("reads the account back with its bundle, a generation and no spaces yet", async () => {
		const reply = await client.me()
		if (!reply.ok) throw new Error(`me failed with ${reply.code}`)
		expect(reply.body.generation).toMatch(/^[0-9a-f]{32}$/)
		expect(reply.body.keys).toEqual(keys.bundle)
		expect(reply.body.spaces).toEqual([])
	})

	it("creates the personal space, and refuses a second create with 409 space-exists", async () => {
		space = await newPersonalSpace({
			accountId: ACCOUNT,
			identity: keys.identity,
			random: cryptoRandom,
		})
		const created = await client.createSpace(space.genesis, space.envelopes)
		if (!created.ok) throw new Error(`create failed with ${created.code}`)
		expect(created.status).toBe(201)
		spaceGeneration = created.body.generation
		expect(created.generation).toBe(spaceGeneration)
		expect(await client.createSpace(space.genesis, space.envelopes)).toMatchObject({
			ok: false,
			status: 409,
			error: "space-exists",
		})
	})

	it("reads the log back: the genesis, and this account's envelope for it", async () => {
		const page = await client.readLog(space.spaceId)
		if (!page.ok) throw new Error(`readLog failed with ${page.code}`)
		expect(page.generation).toBe(spaceGeneration)
		expect(page.body.entries).toEqual([space.genesis])
		expect(page.body.more).toBe(false)
		const [envelope] = page.body.envelopes
		expect(envelope).toMatchObject({ n: 0, recipient: ACCOUNT, epoch: 1 })
		expect(toHex(envelope?.sealed ?? new Uint8Array())).toBe(
			toHex(space.envelopes[0]?.sealed ?? new Uint8Array()),
		)
	})

	it("reads nothing after entry 0, the genesis", async () => {
		expect(await client.readLog(space.spaceId, 0)).toMatchObject({
			ok: true,
			body: { entries: [], envelopes: [], more: false },
		})
	})

	it("pushes one record, and pulls it back with the space's generation", async () => {
		expect(
			await client.push(space.spaceId, [pushChange(space, keys.identity, 0, "Cash")]),
		).toMatchObject({ ok: true, status: 200, body: { seqs: [1] } })
		const pulled = await client.pull(space.spaceId, 0, 100)
		if (!pulled.ok) throw new Error(`pull failed with ${pulled.code}`)
		expect(pulled.generation).toBe(spaceGeneration)
		expect(pulled.body).toMatchObject({ cursor: 1, more: false })
		expect(pulled.body.changes).toMatchObject([{ seq: 1, epoch: 1, author: ACCOUNT }])
	})

	it("refuses a push whose base_seq is stale, with 409 stale naming the record", async () => {
		expect(
			await client.push(space.spaceId, [pushChange(space, keys.identity, 0, "Bank")]),
		).toMatchObject({
			ok: false,
			status: 409,
			error: "stale",
			detail: { stale: [expect.any(String)] },
		})
	})

	it("refuses a pull the wire rules forbid before it is sent, as the relay's bad-request", async () => {
		expect(await client.pull(space.spaceId, 0, 0)).toMatchObject({
			ok: false,
			status: 400,
			error: "bad-request",
			detail: { field: "limit" },
		})
	})

	it("reports a relay that is not listening as sync_relay_unreachable", async () => {
		const unreachable = relayClient({ origin: await closedOrigin() })
		expect(await unreachable.me()).toEqual({ ok: false, code: "sync_relay_unreachable" })
	})
})
