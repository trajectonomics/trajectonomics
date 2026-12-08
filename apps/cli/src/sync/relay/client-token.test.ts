import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { toHex } from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import { relayClient } from "./client"
import { startTestRelay, type TestRelay } from "./test-relay"

describe("relay client against a relay that requires a bearer token", () => {
	const token = toHex(cryptoRandom(20))
	let relay: TestRelay | undefined
	let origin = ""

	beforeAll(async () => {
		relay = await startTestRelay({ token })
		origin = relay.origin
	}, 120_000)

	afterAll(async () => {
		await relay?.stop()
	})

	it("refuses a request with no token, and one with another token, with 401", async () => {
		expect(await relayClient({ origin }).me()).toMatchObject({ ok: false, status: 401 })
		expect(await relayClient({ origin, token: "w".repeat(40) }).me()).toMatchObject({
			ok: false,
			status: 401,
		})
	})

	it("answers a request with the right token", async () => {
		expect(await relayClient({ origin, token }).me()).toMatchObject({ ok: true, status: 200 })
	})
})
