import { describe, expect, it } from "bun:test"
import { relayClient } from "./client"
import { signedTestBundle } from "./test-bundle"

const ORIGIN = "https://sync.example.com"
const TOKEN = "t".repeat(32)

/** A fetch stand-in that records each call and answers with `reply`. */
function recordingFetch(reply: () => Response) {
	const calls: { url: string; init: RequestInit }[] = []
	const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
		calls.push({ url: String(url), init: init ?? {} })
		return reply()
	}) as unknown as typeof fetch
	return { calls, fetcher }
}

describe("relay transport", () => {
	it("sends the bearer token, JSON and no Origin header, and never follows a redirect", async () => {
		const { calls, fetcher } = recordingFetch(() => Response.json({ version: 1 }))
		await relayClient({ origin: ORIGIN, token: TOKEN, fetcher }).putKeys(signedTestBundle())
		const [call] = calls
		if (call === undefined) throw new Error("no request was sent")
		const headers = new Headers(call.init.headers)
		expect(call.url).toBe(`${ORIGIN}/v1/me/keys`)
		expect(call.init.method).toBe("PUT")
		expect(call.init.redirect).toBe("manual")
		expect(headers.get("Authorization")).toBe(`Bearer ${TOKEN}`)
		expect(headers.get("Content-Type")).toBe("application/json")
		expect(headers.has("Origin")).toBe(false)
	})

	it("sends no Authorization header when no token is set, and no body on a GET", async () => {
		const { calls, fetcher } = recordingFetch(() => Response.json({}))
		await relayClient({ origin: ORIGIN, fetcher }).me()
		const [call] = calls
		if (call === undefined) throw new Error("no request was sent")
		const headers = new Headers(call.init.headers)
		expect(headers.has("Authorization")).toBe(false)
		expect(headers.has("Content-Type")).toBe(false)
		expect(call.init.body).toBeUndefined()
	})

	it("reports a request that outlives its timeout as sync_relay_unreachable", async () => {
		const fetcher = ((_url: string, init?: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
			})) as unknown as typeof fetch
		const outcome = await relayClient({ origin: ORIGIN, fetcher, timeoutMs: 10 }).me()
		expect(outcome).toEqual({ ok: false, code: "sync_relay_unreachable" })
	})

	it("reads the Sync-Generation header exactly as sent, and refuses a 2xx whose present header is malformed", async () => {
		const answer = (generation?: string) =>
			recordingFetch(
				() =>
					new Response('{"version":1}', {
						status: 200,
						headers: generation === undefined ? {} : { "Sync-Generation": generation },
					}),
			).fetcher
		const wellFormed = "ab".repeat(16)
		const withHex = await relayClient({ origin: ORIGIN, fetcher: answer(wellFormed) }).putKeys(
			signedTestBundle(),
		)
		expect(withHex.ok && withHex.generation).toBe(wellFormed)
		for (const malformed of [
			wellFormed.toUpperCase(),
			wellFormed.slice(0, 31),
			"g".repeat(32),
			wellFormed + "0",
			"",
		]) {
			const refused = await relayClient({ origin: ORIGIN, fetcher: answer(malformed) }).putKeys(
				signedTestBundle(),
			)
			expect(refused).toMatchObject({
				ok: false,
				code: "sync_relay_refused",
				status: 200,
				error: "bad-generation",
			})
		}
		const absent = await relayClient({ origin: ORIGIN, fetcher: answer() }).putKeys(
			signedTestBundle(),
		)
		expect(absent.ok && absent.generation).toBe(null)
	})

	it("refuses a 2xx body that is not JSON as a bad-response refusal", async () => {
		const { fetcher } = recordingFetch(
			() => new Response("<html>a proxy page</html>", { status: 200 }),
		)
		const outcome = await relayClient({ origin: ORIGIN, fetcher }).me()
		expect(outcome).toMatchObject({
			ok: false,
			code: "sync_relay_refused",
			status: 200,
			error: "bad-response",
		})
	})

	it("refuses a 2xx body nested past 64 levels as a bad-response refusal, as it refuses one that is not JSON", async () => {
		const deep = `${"[".repeat(65)}${"]".repeat(65)}`
		const { fetcher } = recordingFetch(() => new Response(deep, { status: 200 }))
		const outcome = await relayClient({ origin: ORIGIN, fetcher }).me()
		expect(outcome).toMatchObject({
			ok: false,
			code: "sync_relay_refused",
			status: 200,
			error: "bad-response",
		})
	})

	it("refuses a 2xx body with a lone surrogate escape as a bad-response refusal, as it refuses one that is not JSON", async () => {
		const lone = '{"name":"\\ud800"}'
		const { fetcher } = recordingFetch(() => new Response(lone, { status: 200 }))
		const outcome = await relayClient({ origin: ORIGIN, fetcher }).me()
		expect(outcome).toMatchObject({
			ok: false,
			code: "sync_relay_refused",
			status: 200,
			error: "bad-response",
		})
	})

	it("names a stale push as error stale, with the stale list as its detail", async () => {
		const { fetcher } = recordingFetch(() => Response.json({ stale: ["AAAA"] }, { status: 409 }))
		const outcome = await relayClient({ origin: ORIGIN, fetcher }).push("0".repeat(32), [])
		expect(outcome).toMatchObject({
			ok: false,
			code: "sync_relay_refused",
			status: 409,
			error: "stale",
			detail: { stale: ["AAAA"] },
		})
	})
})
