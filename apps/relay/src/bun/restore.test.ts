import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
	makeAccountRootKey,
	makeIdentity,
	type SignedKeyBundle,
	toBase64url,
} from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { backupDataDir } from "./backup"
import { runCli } from "./cli"
import { configFrom, type ServerConfig } from "./config"
import { dataPathsOf } from "./paths"
import { restoreDataDir } from "./restore"
import { startRelay, systemRandom } from "./server"
import { readState } from "./state"
import { apiAt } from "./test-api"
import { changeFor, type Plain, type WireChange } from "./test-records"
import { bundleFor, createSpace, type Space } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "restore-954-".repeat(3)
const ACCOUNT = "local"
const LONG = 30_000

function configOf(dir: string): ServerConfig {
	const result = configFrom({ RELAY_DATA: dir, RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

const record = (id: string): Plain => ({ type: "note", id, fields: { text: `note ${id}` } })

function fileIn(name: string, bytes: string | Uint8Array): string {
	const path = join(makeTempDir(), name)
	writeFileSync(path, bytes)
	return path
}

test(
	"a restore refuses while a server holds the data directory",
	async () => {
		const dir = makeTempDir()
		const backup = join(makeTempDir(), "backup.sqlite")
		const running = await startRelay(configOf(dir))
		try {
			backupDataDir(dir, backup)
			expect(() => restoreDataDir(dir, backup, systemRandom)).toThrow(/another relay holds/)
		} finally {
			await running.stop()
		}
	},
	LONG,
)

test(
	"a restore gives new generations, holds the keys until they are put back, and keeps the replaced database",
	async () => {
		const dir = makeTempDir()
		const backup = join(makeTempDir(), "backup.sqlite")
		const ark = makeAccountRootKey(counterRandom("ark"))
		const identity = makeIdentity(counterRandom("device"))
		const random = counterRandom("draws")
		const bundle: SignedKeyBundle = bundleFor(identity, ACCOUNT, ark, random)
		const signer = { identity, account: ACCOUNT }

		const first = await startRelay(configOf(dir))
		let space!: Space
		let pushed: ReturnType<typeof changeFor>[] = []
		let generationBefore: string | null = null
		try {
			const a = apiAt(first.url, TOKEN)
			await a.call("PUT", "/v1/me/keys", bundle)
			space = await createSpace(a, ACCOUNT, identity, random)
			pushed = [record("n1"), record("n2"), record("n3")].map((plain) =>
				changeFor(space, signer, plain, 0, random),
			)
			await a.call("POST", `/v1/spaces/${space.id}/push`, {
				changes: pushed.map((change) => change.wire),
			})
			generationBefore = (await a.call("GET", `/v1/spaces/${space.id}/log`)).headers.get(
				"sync-generation",
			)
			backupDataDir(dir, backup)
			const later = changeFor(space, signer, record("n4"), 0, random)
			await a.call("POST", `/v1/spaces/${space.id}/push`, { changes: [later.wire] })
		} finally {
			await first.stop()
		}

		// The backup predates the last push, so the clean stop recorded more writes than it holds.
		const recorded = readState(dataPathsOf(dir)) ?? 0
		expect(restoreDataDir(dir, backup, systemRandom)).toEqual({ spaces: 1, accounts: 1 })
		expect(existsSync(join(dir, "relay.sqlite.before-restore"))).toBe(true)
		expect(readState(dataPathsOf(dir))).toBeGreaterThanOrEqual(recorded)

		const second = await startRelay(configOf(dir))
		try {
			const b = apiAt(second.url, TOKEN)
			const log = await b.call("GET", `/v1/spaces/${space.id}/log`)
			const generationAfter = log.headers.get("sync-generation")
			expect(generationAfter).not.toBeNull()
			expect(generationAfter).not.toBe(generationBefore)

			const held = await b.call<{ keys: unknown; keys_held: boolean; generation: string }>(
				"GET",
				"/v1/me",
			)
			expect(held.body).toMatchObject({ keys: null, keys_held: true })
			expect(held.body.generation).not.toBeNull()

			expect((await b.call("PUT", "/v1/me/keys", bundle)).status).toBe(200)
			const back = await b.call<{ keys: SignedKeyBundle; keys_held: boolean }>("GET", "/v1/me")
			expect(back.body).toMatchObject({ keys_held: false, keys: bundle })

			const pulled = await b.call<{ changes: WireChange[] }>(
				"POST",
				`/v1/spaces/${space.id}/pull`,
				{
					cursor: 0,
					limit: 100,
				},
			)
			expect(pulled.body.changes.map((change) => change.blind_id)).toEqual(
				pushed.map((change) => toBase64url(change.blindId)),
			)
			const current = pulled.body.changes.find((change) => change.seq === 3)
			const edit = changeFor(space, signer, record("n3"), current?.seq ?? -1, random)
			expect(
				(await b.call("POST", `/v1/spaces/${space.id}/push`, { changes: [edit.wire] })).status,
			).toBe(200)
		} finally {
			await second.stop()
		}
	},
	LONG,
)

test(
	"a backup that is empty, text, or truncated is refused, and the live data stays as it was",
	async () => {
		const dir = makeTempDir()
		const ark = makeAccountRootKey(counterRandom("ark"))
		const identity = makeIdentity(counterRandom("device"))
		const bundle = bundleFor(identity, ACCOUNT, ark, counterRandom("draws"))
		const first = await startRelay(configOf(dir))
		let real!: Uint8Array
		try {
			await apiAt(first.url, TOKEN).call("PUT", "/v1/me/keys", bundle)
			const backup = join(makeTempDir(), "backup.sqlite")
			backupDataDir(dir, backup)
			real = readFileSync(backup)
		} finally {
			await first.stop()
		}
		const refused = [
			fileIn("empty.sqlite", new Uint8Array()),
			fileIn("text.sqlite", "not a database, just some text\n"),
			fileIn("truncated.sqlite", real.subarray(0, Math.floor(real.byteLength / 2))),
		]
		for (const file of refused) {
			expect(await runCli(["restore", file], { RELAY_DATA: dir })).toBe(1)
			expect(existsSync(join(dir, "RESTORING"))).toBe(false)
		}

		const again = await startRelay(configOf(dir))
		try {
			const me = await apiAt(again.url, TOKEN).call<{
				keys: SignedKeyBundle
				generation: string | null
			}>("GET", "/v1/me")
			expect(me.body.keys).toEqual(bundle)
			expect(me.body.generation).not.toBeNull()
		} finally {
			await again.stop()
		}
	},
	LONG,
)
