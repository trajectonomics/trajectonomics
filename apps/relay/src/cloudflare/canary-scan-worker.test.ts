import { afterAll, beforeAll, expect, test } from "bun:test"
import { expectStatus } from "../bun/test-api"
import { startTestIssuer, type TestIssuer } from "../bun/test-jwks"
import { addMember } from "../bun/test-membership"
import { changeFor, type Plain } from "../bun/test-records"
import { createSpace } from "../bun/test-sync"
import { removeTempDirs } from "../bun/test-temp"
import {
	BLOB_CONTROL,
	CANARY,
	configuredOf,
	MARKER,
	OTHER,
	rawChange,
	relayVars,
	scanAt,
	startCanaryDev,
} from "./test-canary-scan"
import { asMember, asOwner, eventually, listed, personAt } from "./test-relay-people"
import type { WranglerDev } from "./test-wrangler-dev"

/**
 * The canary's storage scan (ADR 0003, decision 4), on the real `wrangler.jsonc` under `wrangler dev`. The scan is reached
 * only through a service binding to `CanaryScan`: a test-only caller Worker holds that binding and passes every other
 * request to the relay, so one port drives both.
 */

const RECORD: Plain = { type: "note", id: "n1", fields: { text: MARKER } }
const SECOND = 60_000

let issuer: TestIssuer | undefined
let dev: WranglerDev | undefined

beforeAll(async () => {
	issuer = await startTestIssuer()
	dev = await startCanaryDev(relayVars(issuerOf().issuer, CANARY))
	console.log(`wrangler: ${dev.readyLine}`)
}, 120_000)

afterAll(() => {
	dev?.stop()
	issuer?.stop()
	removeTempDirs()
})

function baseOf(): string {
	if (dev === undefined) throw new Error("wrangler did not start")
	return dev.url
}

function issuerOf(): TestIssuer {
	if (issuer === undefined) throw new Error("the issuer did not start")
	return issuer
}

test(
	"the caller's port reaches the relay: healthz answers 200",
	async () => {
		const response = await fetch(`${baseOf()}/healthz`)
		expect(response.status).toBe(200)
		console.log("GET /healthz through the caller: 200")
	},
	SECOND,
)

test(
	"the canary's marker is in no storage (the record is ciphertext); its account id, in plain text, is found",
	async () => {
		const canary = await personAt(baseOf(), issuerOf(), CANARY)
		const space = await createSpace(canary.api, canary.account, canary.identity, canary.random)
		const change = changeFor(
			space,
			{ identity: canary.identity, account: canary.account },
			RECORD,
			0,
			canary.random,
		)
		const pushed = await canary.api.call<{ seqs: number[] }>(
			"POST",
			`/v1/spaces/${space.id}/push`,
			{ changes: [change.wire] },
		)
		expectStatus(pushed, 200, "push")
		await eventually(() => listed(canary.api, space.id), "the canary's list shows its space")
		const control = new Uint8Array(48)
		control.set(new TextEncoder().encode(BLOB_CONTROL))
		const raw = await canary.api.call<{ seqs: number[] }>("POST", `/v1/spaces/${space.id}/push`, {
			changes: [rawChange(space, canary, control, 0)],
		})
		expectStatus(raw, 200, "push of the control change")
		expect(raw.body.seqs).toEqual([2])
		const scan = await scanAt(baseOf(), [MARKER, CANARY, BLOB_CONTROL])
		expect(scan.status).toBe(200)
		const counts = configuredOf(scan.text)
		expect(counts.objects).toBe(2)
		expect(counts.tables).toBeGreaterThan(0)
		expect(counts.rows).toBeGreaterThan(0)
		expect(counts.hits[0]).toBe(0)
		expect(counts.hits[1]).toBeGreaterThan(0)
		expect(counts.hits[2]).toBe(1)
		console.log(`POST /scan [marker, canary id, blob control]: ${scan.text}`)
	},
	SECOND,
)

test(
	"another account's space is not scanned: its id is in its log in plain text, and the count stays at the canary's two",
	async () => {
		const other = await personAt(baseOf(), issuerOf(), OTHER)
		const otherSpace = await createSpace(other.api, other.account, other.identity, other.random)
		// The id is in the other space's log, as text: the scan would find it there if it read that space.
		const log = await other.api.call("GET", `/v1/spaces/${otherSpace.id}/log`)
		expectStatus(log, 200, "the other account's log")
		expect(JSON.stringify(log.body)).toContain(OTHER)
		const scan = await scanAt(baseOf(), [OTHER, CANARY])
		const counts = configuredOf(scan.text)
		expect(counts.objects).toBe(2)
		expect(counts.hits[0]).toBe(0)
		expect(counts.hits[1]).toBeGreaterThan(0)
		console.log(`POST /scan [other account id, canary id]: ${scan.text}`)
	},
	SECOND,
)

test(
	"a space shared with the canary is not scanned: only the spaces it owns are",
	async () => {
		const canary = await personAt(baseOf(), issuerOf(), CANARY)
		const other = await personAt(baseOf(), issuerOf(), OTHER)
		// `personAt` restarts the account's draws, so skip past the space the test above created.
		other.random(64)
		const shared = await createSpace(other.api, other.account, other.identity, other.random)
		await addMember(other.api, shared, asOwner(other), asMember(canary), "reader", other.random)
		await eventually(
			() => listed(canary.api, shared.id),
			"the canary's list shows the shared space",
		)
		const scan = await scanAt(baseOf(), [OTHER, CANARY])
		const counts = configuredOf(scan.text)
		expect(counts.objects).toBe(2)
		expect(counts.hits[0]).toBe(0)
		console.log(`POST /scan with a space shared to the canary as reader: ${scan.text}`)
	},
	SECOND,
)

test(
	"a bad needle set fails the call, and no needle is echoed: none, nine, seven characters, 129 characters",
	async () => {
		const seven = "abcdefg"
		const long = "x".repeat(129)
		const nine = Array.from({ length: 9 }, (_, index) => `needle-${index}-abcdef`)
		for (const needles of [[], nine, [seven], [long]]) {
			const scan = await scanAt(baseOf(), needles)
			expect(scan.status).toBe(500)
			expect(JSON.parse(scan.text)).toEqual({
				error: "scan-failed",
				detail: "TypeError: needles: 1 to 8 strings of 8 to 128 characters",
			})
			for (const needle of needles) expect(scan.text).not.toContain(needle)
		}
		console.log(
			"bad needle sets (0, 9, 7 and 129 characters): 500 scan-failed, TypeError, no needle echoed",
		)
	},
	SECOND,
)

test(
	"the relay has no scan route: POST /admin/scan and GET /scan answer 404",
	async () => {
		const token = await issuerOf().sign(CANARY)
		const admin = await fetch(`${baseOf()}/admin/scan`, {
			method: "POST",
			headers: { authorization: `Bearer ${token}` },
		})
		const get = await fetch(`${baseOf()}/scan`, { headers: { authorization: `Bearer ${token}` } })
		expect(admin.status).toBe(404)
		expect(await admin.json()).toEqual({ error: "not-found" })
		expect(get.status).toBe(404)
		console.log("POST /admin/scan and GET /scan on the relay: 404 not-found")
	},
	SECOND,
)

test(
	"with no canary account set, the scan reports configured: false and reads nothing",
	async () => {
		const unset = await startCanaryDev(relayVars(issuerOf().issuer, ""))
		try {
			const scan = await scanAt(unset.url, [MARKER, CANARY])
			expect(scan.status).toBe(200)
			expect(JSON.parse(scan.text)).toEqual({ configured: false })
			console.log(`POST /scan with RELAY_CANARY_ACCOUNT empty: ${scan.text}`)
		} finally {
			unset.stop()
		}
	},
	2 * SECOND,
)
