import { afterEach, describe, expect, test } from "bun:test"
import type { BreakdownReply } from "../lib/snapshot/breakdown"
import { LOADING } from "../lib/view/state"
import { BreakdownReads, breakdownReads } from "./breakdown-reads.svelte"
import { okReply, read, request, transport } from "./breakdown-reads.test-support"
import { snapshotLoader } from "./browser"

afterEach(() => snapshotLoader.replace(LOADING))

describe("the tab's breakdown reads", () => {
	test("one request per key, reused while it is held", async () => {
		const t = transport(okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request(), "token", "")
		await reads.load(request(), "token", "")
		expect(t.asked()).toHaveLength(1)
		expect(reads.entry(request())).toEqual({ status: "done", read })
	})

	test("a different year asks again", async () => {
		const t = transport(okReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request("base", 1, 2030), "token", "")
		await reads.load(request("base", 1, 2031), "token", "")
		expect(t.asked().map((r) => r.year)).toEqual([2030, 2031])
	})

	test("an unwanted queued key is never sent", async () => {
		const t = transport(okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		const pending = reads.load(request(), "token", "")
		reads.clear()
		await pending
		expect(t.asked()).toHaveLength(0)
		expect(reads.entry(request())).toBeUndefined()
	})

	test("a year the person moved past before its turn is never sent", async () => {
		const t = transport(okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		const passed = reads.load(request("base", 1, 2030), "token", "")
		const shown = reads.load(request("base", 1, 2031), "token", "")
		await Promise.all([passed, shown])
		expect(t.asked()).toEqual([request("base", 1, 2031)])
		expect(reads.entry(request("base", 1, 2030))).toBeUndefined()
		expect(reads.entry(request("base", 1, 2031))?.status).toBe("done")
	})

	test("a reply that began before a clear is dropped", async () => {
		let release: (reply: BreakdownReply) => void = () => {}
		const gate = new Promise<BreakdownReply>((resolve) => {
			release = resolve
		})
		const reads = new BreakdownReads(
			async () => gate,
			async () => {},
		)
		const pending = reads.load(request(), "token", "")
		await Promise.resolve()
		reads.clear()
		release(okReply())
		await pending
		expect(reads.entry(request())).toBeUndefined()
	})

	test("a Snapshot publish forgets every read", async () => {
		await breakdownReads.load(request(), null, "")
		expect(breakdownReads.entry(request())).toEqual({ status: "waiting" })
		snapshotLoader.replace(LOADING)
		expect(breakdownReads.entry(request())).toBeUndefined()
	})
})
