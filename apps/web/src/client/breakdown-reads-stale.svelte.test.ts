import { describe, expect, test } from "bun:test"
import type { BreakdownReply } from "../lib/snapshot/breakdown"
import { BreakdownReads } from "./breakdown-reads.svelte"
import { busyReply, okReply, read, request } from "./breakdown-reads.test-support"

const tick = async () => {
	for (let i = 0; i < 8; i++) await Promise.resolve()
}

/** A pair of gates: one holds the busy wait, the other holds a later transport answer. */
function gates() {
	let openWait = () => {}
	let openAsk: (reply: BreakdownReply) => void = () => {}
	const wait = new Promise<void>((resolve) => {
		openWait = resolve
	})
	const answer = new Promise<BreakdownReply>((resolve) => {
		openAsk = resolve
	})
	return {
		openWait: () => openWait(),
		openAsk: (reply: BreakdownReply) => openAsk(reply),
		wait,
		answer,
	}
}

describe("a stale chain never writes over a newer entry", () => {
	test("a publish during a busy wait does not drop the year loaded after it", async () => {
		const gate = gates()
		const asked: number[] = []
		const reads = new BreakdownReads(
			async () => {
				asked.push(1)
				return asked.length === 1 ? busyReply() : gate.answer
			},
			async () => {
				await gate.wait
			},
		)
		const first = reads.load(request(), "token", "")
		await tick()
		reads.clear()
		const second = reads.load(request(), "token", "")
		gate.openWait()
		await tick()
		expect(asked).toHaveLength(2)
		const effect = reads.load(request(), "token", "")
		gate.openAsk(okReply())
		await Promise.all([first, second, effect])
		expect(asked).toHaveLength(2)
		expect(reads.entry(request())).toEqual({ status: "done", read })
	})

	test("a publish while a year is queued does not drop the year loaded after it", async () => {
		const gate = gates()
		const asked: number[] = []
		const reads = new BreakdownReads(
			async (r) => {
				asked.push(r.year)
				if (asked.length === 1) return busyReply()
				if (r.year === 2031 && asked.filter((y) => y === 2031).length === 1) return gate.answer
				return okReply()
			},
			async () => {
				await gate.wait
			},
		)
		const first = reads.load(request("base", 1, 2030), "token", "")
		await tick()
		expect(asked).toEqual([2030])
		const queued = reads.load(request("base", 1, 2031), "token", "")
		await tick()
		reads.clear()
		const again = reads.load(request("base", 1, 2031), "token", "")
		gate.openWait()
		await tick()
		expect(asked).toEqual([2030, 2031])
		const effect = reads.load(request("base", 1, 2031), "token", "")
		gate.openAsk(okReply())
		await Promise.all([first, queued, again, effect])
		expect(asked).toEqual([2030, 2031])
		expect(reads.entry(request("base", 1, 2031))).toEqual({ status: "done", read })
	})
})
