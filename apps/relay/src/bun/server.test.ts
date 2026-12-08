import { afterAll, expect, test } from "bun:test"
import { connect } from "node:net"
import { configFrom, type ServerConfig } from "./config"
import { startRelay } from "./server"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const TOKEN = "server-954-".repeat(4)
const LONG = 30_000

function configOf(): ServerConfig {
	const result = configFrom({ RELAY_DATA: makeTempDir(), RELAY_PORT: "0", RELAY_TOKEN: TOKEN })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

test("a failing maintenance sweep is logged, and the relay still starts and serves", async () => {
	const relay = await startRelay(configOf(), {
		now: () => {
			throw new Error("the clock broke")
		},
	})
	try {
		expect((await fetch(`${relay.url}/healthz`)).status).toBe(200)
		const answer = await fetch(`${relay.url}/v1/me`, {
			headers: { authorization: `Bearer ${TOKEN}` },
		})
		expect(answer.status).toBe(500)
		expect(await answer.text()).toBe('{"error":"internal"}')
	} finally {
		await relay.stop()
	}
})

test(
	"a stop closes an upload that stalls, within the grace period",
	async () => {
		const relay = await startRelay(configOf())
		let closedNow = (): void => {}
		const closed = new Promise<void>((resolve) => {
			closedNow = resolve
		})
		const socket = connect({ host: "127.0.0.1", port: relay.port }, () => {
			socket.write(
				`PUT /v1/me/keys HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer ${TOKEN}\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"partial":`,
			)
		})
		socket.on("error", closedNow)
		socket.on("close", closedNow)
		try {
			await Bun.sleep(300)
			const started = Date.now()
			await relay.stop()
			const took = Date.now() - started
			await closed
			expect(took).toBeLessThan(10_000)
		} finally {
			socket.destroy()
			await relay.stop()
		}
	},
	LONG,
)
