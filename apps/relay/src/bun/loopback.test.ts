import { afterAll, expect, test } from "bun:test"
import { configFrom } from "./config"
import { startRelay } from "./server"
import { rawExchange, rawHead, requestText, upgradeHeaders } from "./test-raw"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "loopback-954-".repeat(3)
const LIVE = "/v1/spaces/0123456789abcdef0123456789abcdef/live"

/** A relay over a fresh directory: with no token, or with one. */
async function relayWith(token?: string) {
	const result = configFrom({
		RELAY_DATA: makeTempDir(),
		RELAY_PORT: "0",
		...(token === undefined ? {} : { RELAY_TOKEN: token }),
	})
	if (!result.ok) throw new Error(result.errors.join("; "))
	return startRelay(result.config)
}

test("with no token, a plain request from this machine is served as the local account", async () => {
	const relay = await relayWith()
	try {
		const answer = await rawExchange(relay.port, [requestText("GET", "/v1/me", relay.port)])
		expect(answer.status).toBe(200)
	} finally {
		await relay.stop()
	}
})

test("a Host header Bun cannot parse is refused with 400 bad-host, never a 500", async () => {
	const relay = await relayWith()
	try {
		const answer = await rawExchange(relay.port, [
			requestText("GET", "/v1/me", relay.port, { Host: "evil@127.0.0.1" }),
		])
		expect(answer.status).toBe(400)
		expect(JSON.parse(answer.body)).toEqual({ error: "bad-host" })
	} finally {
		await relay.stop()
	}
})

test("with no token, a Host that is not this machine is refused with 403 forbidden-host", async () => {
	const relay = await relayWith()
	try {
		const answer = await rawExchange(relay.port, [
			requestText("GET", "/v1/me", relay.port, { Host: "evil.example:8787" }),
		])
		expect(answer.status).toBe(403)
		expect(JSON.parse(answer.body)).toEqual({ error: "forbidden-host" })
	} finally {
		await relay.stop()
	}
})

test("with no token, localhost, [::1] and 127.0.0.1 are this machine, on any port", async () => {
	const relay = await relayWith()
	try {
		for (const host of ["localhost", "LOCALHOST:9", "[::1]:9", "127.0.0.1:1"]) {
			const answer = await rawExchange(relay.port, [
				requestText("GET", "/v1/me", relay.port, { Host: host }),
			])
			expect(answer.status).toBe(200)
		}
	} finally {
		await relay.stop()
	}
})

test("with no token, any Origin is refused with 403 forbidden-origin, on a request and on the WebSocket upgrade", async () => {
	const relay = await relayWith()
	try {
		const origin = { Origin: "https://evil.example" }
		const plain = await rawExchange(relay.port, [requestText("GET", "/v1/me", relay.port, origin)])
		expect(plain.status).toBe(403)
		expect(JSON.parse(plain.body)).toEqual({ error: "forbidden-origin" })
		const upgrade = await rawHead(
			relay.port,
			requestText("GET", LIVE, relay.port, { ...upgradeHeaders(), ...origin }),
		)
		expect(upgrade.status).toBe(403)
	} finally {
		await relay.stop()
	}
})

test("with a token set, a foreign Host or an Origin changes nothing: the token decides", async () => {
	const relay = await relayWith(TOKEN)
	try {
		const auth = { Authorization: `Bearer ${TOKEN}` }
		const foreign = await rawExchange(relay.port, [
			requestText("GET", "/v1/me", relay.port, {
				...auth,
				Host: "evil.example",
				Origin: "https://x.example",
			}),
		])
		expect(foreign.status).toBe(200)
		const anonymous = await rawExchange(relay.port, [
			requestText("GET", "/v1/me", relay.port, { Host: "evil.example" }),
		])
		expect(anonymous.status).toBe(401)
	} finally {
		await relay.stop()
	}
})
