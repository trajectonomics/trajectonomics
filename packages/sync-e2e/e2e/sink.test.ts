import { afterAll, expect, test } from "bun:test"
import { Cli } from "../src/cli"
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

/**
 * The same proof for the compiled `openretire` binary: Bun's fetch honours the proxy variables here
 * too, so a join to a relay that is not on loopback lands at the sink as a `CONNECT`, and the CLI
 * reports the relay unreachable (exit 3). Skipped, with this name as the reason, when no binary is set.
 */
const CLI_BIN = process.env["OPENRETIRE_BIN"]

test.skipIf(CLI_BIN === undefined || CLI_BIN === "")(
	"the real openretire CLI's requests to anywhere but loopback reach the sink",
	async () => {
		const bin = CLI_BIN ?? ""
		const sink = startSink()
		try {
			const cli = new Cli(
				{ home: makeTempDir("cli-sink-home"), trajHome: makeTempDir("cli-sink-traj") },
				bin,
				sink.url,
			)
			await cli.json(["init"])
			const refused = await cli.fail(["sync", "join", "--relay", "https://relay.example.com"], {
				stdin: PASSWORD,
				token: "t".repeat(32),
			})
			expect(refused.exit).toBe(3)
			expect(refused.error.code).toBe("sync_relay_unreachable")
			const seen = sink.records().map((bytes) => new TextDecoder().decode(bytes))
			expect(seen.some((text) => text.startsWith("CONNECT relay.example.com:443"))).toBe(true)
		} finally {
			sink.stop()
		}
	},
	120_000,
)
