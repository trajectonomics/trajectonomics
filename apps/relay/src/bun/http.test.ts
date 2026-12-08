import { afterAll, expect, test } from "bun:test"
import { defaultJwksSource } from "../web/jwks"
import { configFrom } from "./config"
import { createHandler } from "./handler"
import { createLive } from "./live"
import { startRelay } from "./server"
import { apiThrough } from "./test-api"
import { rawExchange, requestText } from "./test-raw"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "http-954-".repeat(4)
const SIX_MIB = 6 * 1024 * 1024
const LONG = 30_000

test(
	"a body declared over 6 MiB is refused with 413 by its content-length",
	async () => {
		const result = configFrom({ RELAY_DATA: makeTempDir(), RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
		if (!result.ok) throw new Error(result.errors.join("; "))
		const relay = await startRelay(result.config)
		try {
			const answer = await rawExchange(relay.port, [
				requestText("PUT", "/v1/me/keys", relay.port, {
					Authorization: `Bearer ${TOKEN}`,
					"Content-Type": "application/json",
					"Content-Length": String(SIX_MIB + 1),
				}),
			])
			expect(answer.status).toBe(413)
			expect(JSON.parse(answer.body)).toEqual({ error: "too-large" })
		} finally {
			await relay.stop()
		}
	},
	LONG,
)

test(
	"a chunked body that runs past 6 MiB is refused with 413 once it passes the limit",
	async () => {
		const result = configFrom({ RELAY_DATA: makeTempDir(), RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
		if (!result.ok) throw new Error(result.errors.join("; "))
		const relay = await startRelay(result.config)
		try {
			const mib = "x".repeat(1024 * 1024)
			const chunks = [
				requestText("PUT", "/v1/me/keys", relay.port, {
					Authorization: `Bearer ${TOKEN}`,
					"Content-Type": "application/json",
					"Transfer-Encoding": "chunked",
				}),
				...Array.from({ length: 7 }, () => `${(1024 * 1024).toString(16)}\r\n${mib}\r\n`),
				"0\r\n\r\n",
			]
			const answer = await rawExchange(relay.port, chunks)
			expect(answer.status).toBe(413)
			expect(JSON.parse(answer.body)).toEqual({ error: "too-large" })
		} finally {
			await relay.stop()
		}
	},
	LONG,
)

test("a failure the core did not expect answers 500 with no trace of its cause", async () => {
	const config = configFrom({ RELAY_DATA: makeTempDir(), RELAY_TOKEN: TOKEN })
	if (!config.ok) throw new Error(config.errors.join("; "))
	const handler = createHandler({
		config: config.config,
		jwks: defaultJwksSource,
		calls: {
			call: () => {
				throw new Error("SECRET-954 /var/lib/relay/relay.sqlite row 7")
			},
			sweep: () => {},
		},
		live: createLive(),
		clock: () => 0,
	})
	const answer = await apiThrough(handler, TOKEN).call("GET", "/v1/me")
	expect(answer.status).toBe(500)
	expect(answer.body).toEqual({ error: "internal" })
	expect(JSON.stringify(answer.body)).not.toContain("SECRET")
})
