import { describe, expect, test } from "bun:test"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { fetchBreakdown } from "./breakdown-remote"
import { HOSTED_BASE } from "./overrides"

const projection = DEMO.reads.projections["base"]
if (!projection?.ok) throw new Error("the Demo lacks a projection of base")
const body = { ok: true, breakdown: { argv: [], ok: true, data: projection.data } }
const UNREADABLE = "The Dashboard could not load this year. Try again."

/** Runs one file read with a stubbed fetch, restoring the browser afterwards. */
async function withFetch(stub: () => Promise<Response>, run: (paths: string[]) => Promise<void>) {
	const realFetch = globalThis.fetch
	const origin = "http://127.0.0.1"
	Object.defineProperty(globalThis, "location", {
		value: { href: `${origin}${HOSTED_BASE}/`, origin },
		configurable: true,
		writable: true,
	})
	const paths: string[] = []
	globalThis.fetch = (async (url: unknown) => {
		paths.push((url as URL).pathname)
		return stub()
	}) as unknown as typeof fetch
	try {
		await run(paths)
	} finally {
		globalThis.fetch = realFetch
		delete (globalThis as { location?: Location }).location
	}
}

describe("the hosted breakdown twin", () => {
	test("a 500 with a success body is failed, not read", async () => {
		await withFetch(
			async () => new Response(JSON.stringify(body), { status: 500 }),
			async (paths) => {
				expect(await fetchBreakdown({ plan: "base", yearStart: 1, year: 2030 }, null, "")).toEqual({
					kind: "failed",
					message: UNREADABLE,
					retry: true,
				})
				expect(paths).toEqual([`${HOSTED_BASE}/demo/breakdown/base/1/2030.json`])
			},
		)
	})

	test("a throwing fetch is the same failure", async () => {
		await withFetch(
			async () => {
				throw new Error("offline")
			},
			async () => {
				expect(await fetchBreakdown({ plan: "base", yearStart: 1, year: 2030 }, null, "")).toEqual({
					kind: "failed",
					message: UNREADABLE,
					retry: true,
				})
			},
		)
	})

	test("a plan name with path characters is encoded once in the file address", async () => {
		await withFetch(
			async () => new Response(JSON.stringify(body)),
			async (paths) => {
				const reply = await fetchBreakdown(
					{ plan: "a/b?#", yearStart: 4, year: 2030 },
					"token",
					"?demo=1",
				)
				expect(reply.kind).toBe("read")
				expect(paths).toEqual([`${HOSTED_BASE}/demo/breakdown/a%2Fb%3F%23/1/2030.json`])
			},
		)
	})
})
