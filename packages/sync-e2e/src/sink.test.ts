import { describe, expect, test } from "bun:test"
import { startSink } from "./sink"

/** Connects to `port`, writes `bytes`, and resolves once the sink has closed the connection. */
async function speak(port: number, bytes: string): Promise<void> {
	await new Promise<void>((resolve, reject) => {
		Bun.connect({
			hostname: "127.0.0.1",
			port,
			socket: {
				open(socket) {
					if (bytes.length > 0) socket.write(bytes)
				},
				data() {},
				close: () => resolve(),
				error: (_socket, error) => reject(error),
			},
		}).catch(reject)
	})
}

const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes)

describe("the sink", () => {
	test("records a plain proxied request and a raw CONNECT, one entry per connection", async () => {
		const sink = startSink()
		const port = Number(new URL(sink.url).port)
		await speak(port, "GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\n\r\n")
		await speak(port, "CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n")
		const [plain, connect] = sink.records()
		expect(text(plain)).toStartWith("GET http://example.com/ HTTP/1.1")
		expect(text(connect)).toStartWith("CONNECT example.com:443 HTTP/1.1")
		sink.stop()
	})

	test("counts a connection that sends no bytes, so zero connections is the only clean result", async () => {
		const sink = startSink()
		expect(sink.records()).toHaveLength(0)
		const port = Number(new URL(sink.url).port)
		// A silent client is not closed by the sink, so the test holds it open and checks the count at once.
		const socket = await Bun.connect({ hostname: "127.0.0.1", port, socket: { data() {} } })
		await Bun.sleep(100)
		expect(sink.records()).toHaveLength(1)
		expect(sink.records()[0]?.length).toBe(0)
		socket.end()
		sink.stop()
	})
})
