import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import type { LogEntry } from "@trajectonomics/sync-core"
import { apiAt, expectStatus, type Live, openLive } from "../bun/test-api"
import { runTwoClients } from "../bun/test-flow"
import { startTestIssuer, type TestIssuer } from "../bun/test-jwks"
import { addMember } from "../bun/test-membership"
import { changeFor, MARKER, type Plain } from "../bun/test-records"
import { removeMember } from "../bun/test-removal"
import { createSpace, type Space } from "../bun/test-sync"
import { removeTempDirs } from "../bun/test-temp"
import { inviteRoundTrip } from "./test-invite-flow"
import { asMember, asOwner, eventually, listed, type Person, personAt } from "./test-relay-people"
import { startWranglerDev, type WranglerDev } from "./test-wrangler-dev"

/**
 * The hosted relay, end to end: the real `wrangler.jsonc` under `wrangler dev`, driven over HTTP and WebSockets with
 * sync-core's own crypto. The tests share one worker and run in order.
 */

const AUDIENCE = "https://sync.test"
const SECOND = 60_000
const RECORD: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} first` } }

let issuer: TestIssuer | undefined
let dev: WranglerDev | undefined

beforeAll(async () => {
	issuer = await startTestIssuer()
	dev = await startWranglerDev({
		config: join(import.meta.dir, "..", "..", "wrangler.jsonc"),
		vars: {
			RELAY_ISSUER: issuer.issuer,
			RELAY_AUDIENCE: AUDIENCE,
			RELAY_STAGE: "allow-list",
			RELAY_ALLOWED_ACCOUNTS: "local,acc-a,acc-b,acc-c",
			RELAY_MAX_SPACES: "1",
		},
		ready: async (url) => (await fetch(`${url}/healthz`)).ok,
	})
	console.log(`wrangler: ${dev.readyLine}`)
}, 120_000)

afterAll(() => {
	const errors = (dev?.output() ?? "").split("\n").filter((line) => /relay:|Error|error/.test(line))
	if (errors.length > 0) console.log(`wrangler errors:\n${errors.slice(0, 40).join("\n")}`)
	dev?.stop()
	issuer?.stop()
	removeTempDirs()
})

function base(): string {
	if (dev === undefined) throw new Error("wrangler did not start")
	return dev.url
}

const tokenFor = (sub: string): Promise<string> => issuerOf().sign(sub)

/** A person on the relay, made with the running issuer. */
const person = (account: string): Promise<Person> => personAt(base(), issuerOf(), account)

function issuerOf(): TestIssuer {
	if (issuer === undefined) throw new Error("the issuer did not start")
	return issuer
}

const wsUrl = (spaceId: string) => `${base().replace("http", "ws")}/v1/spaces/${spaceId}/live`

/** State the ordered tests pass along. */
const shared: { a?: Person; b?: Person; space?: Space; head?: LogEntry; liveB?: Live } = {}

test(
	"healthz answers 200 with ok",
	async () => {
		const response = await fetch(`${base()}/healthz`)
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ ok: true })
		console.log("GET /healthz: 200 {ok:true}")
	},
	SECOND,
)

test(
	"a call with no token is 401 with a Bearer challenge",
	async () => {
		const response = await fetch(`${base()}/v1/me`)
		expect(response.status).toBe(401)
		expect(response.headers.get("www-authenticate")).toBe("Bearer")
		expect(await response.json()).toEqual({ error: "unauthorized" })
		console.log("GET /v1/me without a token: 401 unauthorized, www-authenticate: Bearer")
	},
	SECOND,
)

test(
	"an account outside the allow-list is refused as closed-beta",
	async () => {
		const answer = await apiAt(base(), await tokenFor("acc-d")).call("GET", "/v1/me")
		expect(answer.status).toBe(403)
		expect(answer.body).toEqual({ error: "closed-beta" })
		console.log("GET /v1/me as acc-d (not allowed): 403 closed-beta")
	},
	SECOND,
)

test(
	"one account's two devices create, push, pull and edit through the relay",
	async () => {
		await runTwoClients(base(), await tokenFor("local"))
		console.log(
			"two devices of one account: keys, create, push, pull, live edit and stale fix all pass",
		)
	},
	SECOND,
)

test(
	"two accounts share a space: create, add a member, push, the live sockets see seq, and both lists show it",
	async () => {
		const a = await person("acc-a")
		const b = await person("acc-b")
		const space = await createSpace(a.api, a.account, a.identity, a.random)
		const added = await addMember(a.api, space, asOwner(a), asMember(b), "writer", a.random)
		const current: Space = { ...space, genesis: added }
		const liveA = await openLive(wsUrl(space.id), await tokenFor("acc-a"))
		const liveB = await openLive(wsUrl(space.id), await tokenFor("acc-b"))
		const change = changeFor(
			current,
			{ identity: a.identity, account: a.account },
			RECORD,
			0,
			a.random,
		)
		const pushed = await a.api.call<{ seqs: number[] }>("POST", `/v1/spaces/${space.id}/push`, {
			changes: [change.wire],
		})
		expectStatus(pushed, 200, "push")
		expect(pushed.body.seqs).toEqual([1])
		expect(JSON.parse(await liveA.next())).toEqual({ seq: 1 })
		expect(JSON.parse(await liveB.next())).toEqual({ seq: 1 })
		await eventually(() => listed(b.api, space.id), "acc-b's list shows the space")
		await eventually(() => listed(a.api, space.id), "acc-a's list shows the space")
		console.log(
			"two accounts: push answered seqs [1]; both live sockets got {seq:1}; both /v1/me lists show the space",
		)
		Object.assign(shared, { a, b, space, head: added, liveB })
	},
	SECOND,
)

test(
	"removing the member closes their socket with 4410 and drops the space from their list",
	async () => {
		const { a, b, space, head, liveB } = shared
		if (
			a === undefined ||
			b === undefined ||
			space === undefined ||
			head === undefined ||
			liveB === undefined
		) {
			throw new Error("the two-account test did not run")
		}
		await removeMember(a.api, space, asOwner(a), b.account, head, a.random)
		expect(await liveB.closed).toBe(4410)
		await eventually(async () => !(await listed(b.api, space.id)), "acc-b's list drops the space")
		console.log("removed member: socket closed 4410; /v1/me no longer lists the space")
	},
	SECOND,
)

test(
	"a stranger's call on the space is 404 and carries no Sync-Generation",
	async () => {
		const { space } = shared
		if (space === undefined) throw new Error("the two-account test did not run")
		const stranger = apiAt(base(), await tokenFor("acc-c"))
		const answer = await stranger.call("GET", `/v1/spaces/${space.id}/log`)
		expect(answer.status).toBe(404)
		expect(answer.headers.get("sync-generation")).toBeNull()
		console.log("stranger GET log: 404, no Sync-Generation header")
	},
	SECOND,
)

test(
	"an invite on the shared space: a join request is listed to its owner, and a cancelled invite refuses the requester",
	async () => {
		const { a, space } = shared
		if (a === undefined || space === undefined) throw new Error("the two-account test did not run")
		await inviteRoundTrip(a, space, await person("acc-c"))
		console.log(
			"invite on the shared space: acc-a lists acc-c's request; cancelled, acc-c reads 404",
		)
	},
	SECOND,
)

test(
	"an account at the owned-space cap is refused a create with too-many-spaces",
	async () => {
		const { a, space } = shared
		if (a === undefined || space === undefined) throw new Error("the two-account test did not run")
		await eventually(() => listed(a.api, space.id), "acc-a's list counts the space")
		await expect(createSpace(a.api, a.account, a.identity, a.random)).rejects.toThrow(
			"create answered 403",
		)
		console.log("acc-a at RELAY_MAX_SPACES=1: a second create answers 403 too-many-spaces")
	},
	SECOND,
)
