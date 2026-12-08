import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import {
	makeAccountRootKey,
	makeIdentity,
	openIdentity,
	type SignedKeyBundle,
	toBase64url,
	verifyKeyBundle,
} from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { configFrom, type ServerConfig } from "./config"
import { startRelay } from "./server"
import { apiAt, openLive } from "./test-api"
import { openChange, openSpaceKeys } from "./test-open"
import { changeFor, type LogReply, type Plain, type WireChange } from "./test-records"
import { bundleFor, createSpace } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "two-clients-954-".repeat(3)
const MARKER = "PLAINTEXT-MARKER-954"
const ACCOUNT = "local"
const LONG = 30_000

const batch: Plain[] = [
	{ type: "note", id: "n1", fields: { text: `${MARKER} first` } },
	{ type: "note", id: "n2", fields: { text: `${MARKER} second` } },
	{ type: "note", id: "n3", fields: { text: `${MARKER} third` } },
]

function configOf(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

test(
	"two devices of one account share an encrypted space, and the disk holds no plaintext",
	async () => {
		const dir = makeTempDir()
		const relay = await startRelay(configOf(dir))
		let firstCiphertext: Uint8Array = new Uint8Array()
		try {
			const a = apiAt(relay.url, TOKEN)
			const ark = makeAccountRootKey(counterRandom("ark"))
			const identityA = makeIdentity(counterRandom("device A"))
			const random = counterRandom("device A draws")
			const bundle = bundleFor(identityA, ACCOUNT, ark, random)
			expect((await a.call("PUT", "/v1/me/keys", bundle)).status).toBe(200)
			const space = await createSpace(a, ACCOUNT, identityA, random)
			const signerA = { identity: identityA, account: ACCOUNT }
			const sealed = batch.map((record) => changeFor(space, signerA, record, 0, random))
			firstCiphertext = sealed[0]?.ciphertext ?? firstCiphertext
			const pushed = await a.call<{ seqs: number[] }>("POST", `/v1/spaces/${space.id}/push`, {
				changes: sealed.map((change) => change.wire),
			})
			expect(pushed.status).toBe(200)
			expect(pushed.body.seqs).toEqual([1, 2, 3])

			const live = await openLive(
				`${relay.url.replace("http", "ws")}/v1/spaces/${space.id}/live`,
				TOKEN,
			)
			const b = apiAt(relay.url, TOKEN)
			const me = await b.call<{
				keys: SignedKeyBundle
				spaces: { space_id: string; role: string }[]
			}>("GET", "/v1/me")
			expect(me.body.spaces).toEqual([{ space_id: space.id, role: "owner" }])
			const identityB = openIdentity({ ark, encryptedIdentity: me.body.keys.encryptedIdentity })
			expect(
				verifyKeyBundle(me.body.keys, {
					trustedSigningKey: identityB.ed25519Public,
					accountId: ACCOUNT,
					lastSeenVersion: 1,
				}),
			).toBe(true)
			const log = (await b.call<LogReply>("GET", `/v1/spaces/${space.id}/log`)).body
			const keys = await openSpaceKeys(log, identityB, ACCOUNT, space.bytes)
			expect(keys.spaceKey).toEqual(space.spaceKey)
			const pulled = await b.call<{ changes: WireChange[] }>(
				"POST",
				`/v1/spaces/${space.id}/pull`,
				{
					cursor: 0,
					limit: 100,
				},
			)
			const opened = pulled.body.changes.map((change) =>
				openChange({ bytes: space.bytes, ...keys }, change),
			)
			expect(opened.map((record) => record.fields)).toEqual(batch.map((record) => record.fields))

			const signerB = { identity: identityB, account: ACCOUNT }
			const edit: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} edited by B` } }
			const edited = changeFor(space, signerB, edit, 1, random)
			expect(
				(await b.call("POST", `/v1/spaces/${space.id}/push`, { changes: [edited.wire] })).status,
			).toBe(200)
			expect(JSON.parse(await live.next())).toEqual({ seq: 4 })

			const stale = changeFor(space, signerA, batch[0] as Plain, 0, random)
			const refused = await a.call<{ stale: string[] }>("POST", `/v1/spaces/${space.id}/push`, {
				changes: [stale.wire],
			})
			expect(refused.status).toBe(409)
			expect(refused.body.stale).toEqual([toBase64url(sealed[0]?.blindId ?? new Uint8Array())])

			const current = await a.call<{ changes: WireChange[] }>(
				"POST",
				`/v1/spaces/${space.id}/pull`,
				{
					cursor: 0,
					limit: 100,
				},
			)
			const seq =
				current.body.changes.find((change) => change.blind_id === refused.body.stale[0])?.seq ?? -1
			const fixed = changeFor(
				space,
				signerA,
				{ type: "note", id: "n1", fields: { text: `${MARKER} A again` } },
				seq,
				random,
			)
			expect(
				(await a.call("POST", `/v1/spaces/${space.id}/push`, { changes: [fixed.wire] })).status,
			).toBe(200)
			live.close()
		} finally {
			await relay.stop()
		}
		const files = ["relay.sqlite", "relay.sqlite-wal", "relay.sqlite-shm"]
			.map((name) => join(dir, name))
			.filter((path) => existsSync(path))
		const database = readFileSync(join(dir, "relay.sqlite"))
		expect(database.indexOf(firstCiphertext)).toBeGreaterThan(-1)
		for (const path of files) {
			expect(readFileSync(path).indexOf(Buffer.from(MARKER))).toBe(-1)
		}
	},
	LONG,
)
