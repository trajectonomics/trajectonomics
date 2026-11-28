import { describe, expect, test } from "bun:test"
import type { BreakdownReply } from "../lib/snapshot/breakdown"
import { BreakdownReads } from "./breakdown-reads.svelte"
import {
	busyReply,
	okReply,
	read,
	request,
	transport,
	waitingReply,
} from "./breakdown-reads.test-support"

const tick = async () => {
	for (let i = 0; i < 8; i++) await Promise.resolve()
}
const busy = busyReply()

describe("the tab's read, row by row", () => {
	test("paging to another year during a busy wait does not ask the old year again", async () => {
		let openWait = () => {}
		const waitGate = new Promise<void>((resolve) => {
			openWait = resolve
		})
		const t = transport(busy, okReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {
			await waitGate
		})
		const first = reads.load(request("base", 1, 2030), "token", "")
		await tick()
		expect(t.asked().map((r) => r.year)).toEqual([2030])
		const second = reads.load(request("base", 1, 2031), "token", "")
		openWait()
		await Promise.all([first, second])
		expect(t.asked().map((r) => r.year)).toEqual([2030, 2031])
	})

	test("a gated first ask holds the second until it settles", async () => {
		let release: (reply: BreakdownReply) => void = () => {}
		const gate = new Promise<BreakdownReply>((resolve) => {
			release = resolve
		})
		const asked: number[] = []
		const reads = new BreakdownReads(
			async (r) => {
				asked.push(r.year)
				return asked.length === 1 ? gate : okReply()
			},
			async () => {},
		)
		const first = reads.load(request("base", 1, 2030), "token", "")
		await tick()
		expect(asked).toEqual([2030])
		const second = reads.load(request("base", 1, 2031), "token", "")
		await tick()
		expect(asked).toEqual([2030])
		release(okReply())
		await Promise.all([first, second])
		expect(asked).toEqual([2030, 2031])
		expect(reads.entry(request("base", 1, 2031))?.status).toBe("done")
	})

	test("2030, 2031, 2030 leaves 2030 done without a third send", async () => {
		const t = transport(okReply(), okReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request("base", 1, 2030), "token", "")
		await reads.load(request("base", 1, 2031), "token", "")
		await reads.load(request("base", 1, 2030), "token", "")
		expect(t.asked().map((r) => r.year)).toEqual([2030, 2031])
		expect(reads.entry(request("base", 1, 2030))).toEqual({ status: "done", read })
	})

	test("a second load without a token keeps the waiting entry", async () => {
		const t = transport(waitingReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request(), null, "")
		await reads.load(request(), null, "")
		expect(t.asked()).toHaveLength(1)
		expect(reads.entry(request())).toEqual({ status: "waiting" })
	})
})
