import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { expectStatus, type Live, openLive } from "../bun/test-api"
import { startTestIssuer, type TestIssuer } from "../bun/test-jwks"
import { addMember } from "../bun/test-membership"
import { createSpace, type Space } from "../bun/test-sync"
import { removeTempDirs } from "../bun/test-temp"
import { asMember, asOwner, eventually, listed, type Person, personAt } from "./test-relay-people"
import { startWranglerDev, type WranglerDev } from "./test-wrangler-dev"

/**
 * The restore rule under `wrangler dev` (relay ADR 0002, decision 10). The drill instance has an `ADMIN_TOKEN` and the
 * test hook; the bare instance has no token, so its admin routes answer 404. Local development has no point-in-time
 * recovery, so a real restore answers 501 here and only the marker path is driven.
 */

const ADMIN = "0123456789abcdef0123456789abcdef"
const WRONG = "fedcba9876543210fedcba9876543210"
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const RESTART = 1012
/** The test hook keeps an object closed this long after it answers, so a call in the window meets the gate. */
const HOLD = 1500

let issuer: TestIssuer | undefined
let drill: WranglerDev | undefined
let bare: WranglerDev | undefined
const shared: { a?: Person; space?: Space } = {}

function required<T>(value: T | undefined, what: string): T {
	if (value === undefined) throw new Error(`${what} did not run`)
	return value
}

beforeAll(async () => {
	issuer = await startTestIssuer()
	const config = join(import.meta.dir, "..", "..", "wrangler.jsonc")
	const vars = {
		RELAY_ISSUER: issuer.issuer,
		RELAY_AUDIENCE: "https://sync.test",
		RELAY_STAGE: "allow-list",
		RELAY_ALLOWED_ACCOUNTS: "acc-a,acc-b",
	}
	const ready = async (url: string) => (await fetch(`${url}/healthz`)).ok
	drill = await startWranglerDev({
		config,
		vars: { ...vars, ADMIN_TOKEN: ADMIN, RELAY_TEST_HOOKS: "1" },
		ready,
	})
	bare = await startWranglerDev({ config, vars, ready })
	console.log(`drill instance: ${drill.readyLine}`)
	console.log(`bare instance (no ADMIN_TOKEN): ${bare.readyLine}`)
}, 240_000)

afterAll(() => {
	drill?.stop()
	bare?.stop()
	issuer?.stop()
	removeTempDirs()
})

const drillUrl = () => required(drill, "the drill instance").url
const bareUrl = () => required(bare, "the bare instance").url
const issuerOf = () => required(issuer, "the issuer")

/** A POST to an admin route with a JSON body; `token` null sends no Authorization header. */
async function admin(base: string, path: string, body: unknown, token: string | null = ADMIN) {
	const headers: Record<string, string> = { "content-type": "application/json" }
	if (token !== null) headers["authorization"] = `Bearer ${token}`
	const response = await fetch(`${base}${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	})
	return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

/** The socket's close code, or a failure after 30 seconds. */
function closeCodeOf(live: Live): Promise<number> {
	return Promise.race([
		live.closed,
		Bun.sleep(30_000).then(() => Promise.reject(new Error("the socket did not close"))),
	])
}

test(
	"without ADMIN_TOKEN the admin routes answer 404, and the hook too",
	async () => {
		const body = { kind: "account", id: "acc-b", at: 1 }
		expect(await admin(bareUrl(), "/admin/restore", body)).toEqual({
			status: 404,
			body: { error: "not-found" },
		})
		expect((await admin(bareUrl(), "/admin/test-mark-restored", body)).status).toBe(404)
		console.log(
			"bare instance (no ADMIN_TOKEN): POST /admin/restore and the hook are 404 not-found",
		)
	},
	MINUTE,
)

test(
	"a missing or wrong token is 401, and the right token with local dev answers 501 and writes nothing",
	async () => {
		const body = { kind: "account", id: "acc-b", at: 1 }
		expect((await admin(drillUrl(), "/admin/restore", body, null)).status).toBe(401)
		expect(await admin(drillUrl(), "/admin/restore", body, WRONG)).toEqual({
			status: 401,
			body: { error: "unauthorized" },
		})
		const asked = await admin(drillUrl(), "/admin/restore", { ...body, at: Date.now() })
		expect(asked.status).toBe(501)
		expect(asked.body).toMatchObject({ error: "restore-unsupported" })
		expect(typeof asked.body["detail"]).toBe("string")
		expect((await admin(drillUrl(), "/admin/restore", { ...body, at: -1 })).status).toBe(400)
		const old = { ...body, at: Date.now() - 31 * DAY }
		expect(await admin(drillUrl(), "/admin/restore", old)).toEqual({
			status: 400,
			body: { error: "bad-request", field: "at" },
		})
		console.log(
			"drill instance: no or wrong token is 401; the right token answers 501 restore-unsupported (local dev has no PITR); a negative at or one 31 days old is 400",
		)
	},
	MINUTE,
)

test(
	"the hook for a space closes a live socket 1012, and the next call carries a new Sync-Generation",
	async () => {
		const a = await personAt(drillUrl(), issuerOf(), "acc-a")
		const b = await personAt(drillUrl(), issuerOf(), "acc-b")
		const space = await createSpace(a.api, a.account, a.identity, a.random)
		await addMember(a.api, space, asOwner(a), asMember(b), "writer", a.random)
		const liveB: Live = await openLive(
			`${drillUrl().replace("http", "ws")}/v1/spaces/${space.id}/live`,
			await issuerOf().sign("acc-b"),
		)
		const before = await a.api.call("GET", `/v1/spaces/${space.id}/log`)
		expectStatus(before, 200, "GET the log before the restore")
		const generation = before.headers.get("sync-generation")
		expect(generation).not.toBeNull()

		const hook = await admin(drillUrl(), "/admin/test-mark-restored", {
			kind: "space",
			id: space.id,
			hold_ms: HOLD,
		})
		expect(hook.status).toBe(202)
		// The 1012 reaches the device when the object aborts, after the hold, so the window call goes first.
		const closed = closeCodeOf(liveB)
		const during = await a.api.call("GET", `/v1/spaces/${space.id}/log`)
		expect(during.status).toBe(503)
		expect(during.body).toEqual({ error: "restoring" })
		console.log(`during the ${HOLD} ms hold: GET the log answers 503 restoring`)
		await Bun.sleep(HOLD + 300)
		expect(await closed).toBe(RESTART)

		const after = await a.api.call("GET", `/v1/spaces/${space.id}/log`)
		expectStatus(after, 200, "GET the log after the hold")
		const restored = after.headers.get("sync-generation")
		expect(restored).not.toBe(generation)
		console.log(
			`hook for the space: 202 ${JSON.stringify(hook.body)}; acc-b's socket closed ${RESTART}; Sync-Generation ${generation} -> ${restored}`,
		)
		await eventually(() => listed(a.api, space.id), "acc-a's list still shows the space")
		await eventually(() => listed(b.api, space.id), "acc-b's list still shows the space")
		console.log("both accounts' /v1/me still list the space after the restore")
		Object.assign(shared, { a, space })
	},
	MINUTE * 3,
)

test(
	"the hook for an account with a bundle answers keys null and keys_held true, and a PUT of the same bundle clears it",
	async () => {
		const person = required(shared.a, "the space test")
		const hook = await admin(drillUrl(), "/admin/test-mark-restored", {
			kind: "account",
			id: person.account,
			hold_ms: HOLD,
		})
		expect(hook.status).toBe(202)
		await Bun.sleep(HOLD + 300)
		const held = await person.api.call<{ keys: unknown; keys_held: boolean }>("GET", "/v1/me")
		expectStatus(held, 200, "GET /v1/me after the account hook")
		expect(held.body).toMatchObject({ keys: null, keys_held: true })
		console.log("account hook: GET /v1/me answers keys null, keys_held true")

		expectStatus(await person.api.call("PUT", "/v1/me/keys", person.bundle), 200, "PUT the bundle")
		const cleared = await person.api.call<{ keys: unknown; keys_held: boolean }>("GET", "/v1/me")
		expect(cleared.body.keys_held).toBe(false)
		expect(cleared.body.keys).not.toBeNull()
		console.log("PUT /v1/me/keys with the same bundle: keys_held false, keys returned")
	},
	MINUTE,
)
