import { afterAll, expect, test } from "bun:test"
import { Phone } from "../src/phone"
import { startSink } from "../src/sink"
import { makeTempDir, removeTempDirs } from "../src/temp"

/** A password that passes OpenJot's strength rule. It guards nothing: no relay is reached. */
const PASSWORD = "Proof-lantern-8841-zebra"

afterAll(() => removeTempDirs())

/**
 * The sink is only proof if the real binary's traffic reaches it. A phone pointed at a relay that is not on loopback must
 * land there, by `CONNECT` for https and by a proxied request for http. This fails if `HttpRelay` stops honouring the proxy
 * variables (for example with `.no_proxy()`), which would leave every journey's empty sink meaning nothing.
 */
test("the real sync-phone's requests to anywhere but loopback reach the sink", async () => {
	const bin = process.env["SYNC_PHONE_BIN"]
	if (bin === undefined || bin === "")
		throw new Error("SYNC_PHONE_BIN is not set: run `bun run e2e`")
	const sink = startSink()
	try {
		for (const relayUrl of ["https://relay.example.com", "http://192.168.1.5:8787"]) {
			const phone = new Phone(makeTempDir("sink-canary"), bin, sink.url)
			const input = { relayUrl, token: "t".repeat(32), password: PASSWORD }
			const refused = await phone.tryRun("turn-on", input)
			expect(refused.ok).toBe(false)
		}
		const seen = sink.records().map((bytes) => new TextDecoder().decode(bytes))
		expect(seen.some((text) => text.startsWith("CONNECT relay.example.com:443"))).toBe(true)
		expect(seen.some((text) => text.includes("http://192.168.1.5:8787/v1/me"))).toBe(true)
	} finally {
		sink.stop()
	}
}, 120_000)
