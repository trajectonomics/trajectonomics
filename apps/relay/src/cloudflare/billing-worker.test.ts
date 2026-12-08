import { afterAll, beforeAll, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { createHmac } from "node:crypto"
import { join } from "node:path"
import { startTestIssuer, type TestIssuer } from "../bun/test-jwks"
import { changeFor, MARKER, type Plain } from "../bun/test-records"
import { createSpace, type Space } from "../bun/test-sync"
import { makeTempDir, removeTempDirs } from "../bun/test-temp"
import { type FakePolar, startFakePolar, subscriptionFixture } from "./test-polar"
import { asOwner, eventually, type Person, personAt } from "./test-relay-people"
import { startWranglerDev, type WranglerDev } from "./test-wrangler-dev"
import { wranglerBin } from "./test-wrangler-spawn"

/**
 * The billing path end to end: the real `wrangler.jsonc` under `wrangler dev`, with the local D1 migration applied, a
 * fake Polar on a loopback port, and signed webhooks. One ordered test; each proven behaviour prints one log line.
 */

const AUDIENCE = "https://sync.test"
const WEBHOOK_SECRET = `whsec_${Buffer.from("relay-billing-integration-key").toString("base64")}`
const PRODUCT = "p-sync"
const RECORD: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} billing` } }

let issuer: TestIssuer | undefined
let dev: WranglerDev | undefined
let polar: FakePolar | undefined

beforeAll(async () => {
	issuer = await startTestIssuer()
	const fake = startFakePolar()
	polar = fake
	const persistTo = makeTempDir()
	const migrated = spawnSync(
		"node",
		[
			wranglerBin(),
			"d1",
			"migrations",
			"apply",
			"traj-relay",
			"--local",
			"--persist-to",
			persistTo,
		],
		{ cwd: join(import.meta.dir, "..", ".."), encoding: "utf8" },
	)
	if (migrated.status !== 0) throw new Error(`the D1 migration did not apply:\n${migrated.stdout}`)
	dev = await startWranglerDev({
		config: join(import.meta.dir, "..", "..", "wrangler.jsonc"),
		persistTo,
		testScheduled: true,
		vars: {
			RELAY_ISSUER: issuer.issuer,
			RELAY_AUDIENCE: AUDIENCE,
			RELAY_STAGE: "allow-list",
			RELAY_TEST_HOOKS: "1",
			RELAY_ALLOWED_ACCOUNTS: "ana,bo,cy,dee,eve",
			RELAY_PAID_FROM: String(Date.UTC(2026, 0, 1)),
			RELAY_POLAR_API: `http://127.0.0.1:${fake.port}`,
			RELAY_POLAR_PRODUCTS: `sync-month:${PRODUCT},family-month:p-family`,
			POLAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
			POLAR_TOKEN: "polar-test-token",
		},
		ready: async (url) => (await fetch(`${url}/healthz`)).ok,
	})
	console.log(`wrangler: ${dev.readyLine}`)
}, 180_000)

afterAll(() => {
	dev?.stop()
	polar?.stop()
	issuer?.stop()
	removeTempDirs()
})

function base(): string {
	if (dev === undefined) throw new Error("wrangler did not start")
	return dev.url
}
function issuerOf(): TestIssuer {
	if (issuer === undefined) throw new Error("the issuer did not start")
	return issuer
}
function fakePolar(): FakePolar {
	if (polar === undefined) throw new Error("the fake Polar did not start")
	return polar
}

/** A signed Standard Webhooks request whose body is `body`, signed over `signedBody`. */
async function webhook(body: string, signedBody = body): Promise<Response> {
	const id = `msg_${crypto.randomUUID()}`
	const ts = String(Math.floor(Date.now() / 1000))
	const key = Buffer.from(WEBHOOK_SECRET.slice("whsec_".length), "base64")
	const signature = createHmac("sha256", key).update(`${id}.${ts}.${signedBody}`).digest("base64")
	return fetch(`${base()}/v1/billing/polar`, {
		method: "POST",
		headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${signature}` },
		body,
	})
}

/** A paid subscription for `holder`, delivered by a signed `subscription.active`. */
async function pay(holder: string): Promise<void> {
	const data = subscriptionFixture(PRODUCT, holder, "active", Date.now())
	expect((await webhook(JSON.stringify({ type: "subscription.active", data }))).status).toBe(202)
}

async function createAs(person: Person): Promise<Space> {
	return createSpace(person.api, person.account, person.identity, person.random)
}

test("the billing path, end to end under wrangler dev", async () => {
	const polarSeen = fakePolar()
	const ana = await personAt(base(), issuerOf(), "ana")
	const bo = await personAt(base(), issuerOf(), "bo")

	// An account that never paid is refused a space once the paid start has passed.
	await expect(createAs(bo)).rejects.toThrow("create answered 402")
	console.log("bo (never paid, after RELAY_PAID_FROM): POST /v1/spaces is 402 lapsed")

	// A body altered after signing is refused.
	const genuine = JSON.stringify({
		type: "subscription.active",
		data: subscriptionFixture(PRODUCT, "eve", "active", Date.now()),
	})
	const tampered = await webhook(genuine.replace("active", "revoked"), genuine)
	expect(tampered.status).toBe(401)
	console.log("POST /v1/billing/polar with a body altered after signing: 401")

	// A paid holder's webhook covers it at once, and its space creates.
	await pay("ana")
	const anaSpace = await createAs(ana)
	console.log("ana (signed subscription.active): POST /v1/spaces is 201")
	const dee = await personAt(base(), issuerOf(), "dee")
	await pay("dee")
	await createAs(dee)
	console.log("dee (fresh account, webhook first): POST /v1/spaces is 201")

	// The holder seats a second account; a third is refused on Sync, and a non-holder cannot seat.
	const cy = await personAt(base(), issuerOf(), "cy")
	expect((await ana.api.call("PUT", "/v1/plan/seats/cy")).status).toBe(200)
	await createAs(cy)
	console.log("ana seats cy: PUT /v1/plan/seats/cy is 200, and cy creates a space: 201")
	const full = await ana.api.call("PUT", "/v1/plan/seats/eve")
	expect(full.body).toEqual({ error: "plan-full", size: 2 })
	console.log("ana seats a third account on Sync: PUT /v1/plan/seats/eve is 409 plan-full size 2")
	const notHolder = await bo.api.call("PUT", "/v1/plan/seats/dee")
	expect(notHolder.body).toEqual({ error: "not-holder" })
	console.log("bo (not a holder): PUT /v1/plan/seats/dee is 403 not-holder")

	// Checkout goes to Polar for the caller, and an unconfigured product is 404.
	const sync = await ana.api.call("POST", "/v1/plan/checkout", { plan: "sync", interval: "month" })
	expect(sync.status).toBe(200)
	expect(polarSeen.checkouts).toContainEqual(
		expect.objectContaining({ external_customer_id: "ana", products: [PRODUCT] }),
	)
	console.log(
		"ana: POST /v1/plan/checkout is 200 with Polar's url; Polar saw external_customer_id=ana",
	)
	const founding = await ana.api.call("POST", "/v1/plan/checkout", {
		plan: "founding",
		interval: "month",
	})
	expect(founding.body).toEqual({ error: "no-such-plan" })
	console.log("ana: POST /v1/plan/checkout for an unconfigured product is 404 no-such-plan")

	// The daily reconcile, with Polar listing nothing, ends the subscriptions and starts the lapse.
	polarSeen.listing.items = []
	const scheduled = await fetch(`${base()}/cdn-cgi/handler/scheduled`)
	console.log(`scheduled handler fired: ${scheduled.status}`)
	await eventually(async () => {
		const plan = await ana.api.call<{ lapsed_at: number | null }>("GET", "/v1/plan")
		return plan.body.lapsed_at !== null
	}, "the reconcile to lapse ana")
	const lapsed = await ana.api.call<{ covered: boolean; lapsed_at: number }>("GET", "/v1/plan")
	expect(lapsed.body.covered).toBe(false)
	console.log(
		`ana after the reconcile: GET /v1/plan lapsed_at=${lapsed.body.lapsed_at}, covered=false`,
	)

	// Pushes to a lapsed owner's space are refused, and a pull still reads.
	const change = changeFor(anaSpace, asOwner(ana), RECORD, 0, ana.random)
	const pushed = await ana.api.call("POST", `/v1/spaces/${anaSpace.id}/push`, {
		changes: [change.wire],
	})
	expect(pushed.status).toBe(402)
	console.log(`ana's lapsed space: POST /v1/spaces/${anaSpace.id.slice(0, 8)}…/push is 402 lapsed`)
	const pulled = await ana.api.call("POST", `/v1/spaces/${anaSpace.id}/pull`, {
		cursor: 0,
		limit: 10,
	})
	expect(pulled.status).toBe(200)
	console.log(`ana's lapsed space: POST /v1/spaces/${anaSpace.id.slice(0, 8)}…/pull is 200`)
})
