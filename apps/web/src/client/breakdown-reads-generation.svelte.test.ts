import { describe, expect, test } from "bun:test"
import type { BreakdownReply } from "../lib/snapshot/breakdown"
import { BreakdownReads } from "./breakdown-reads.svelte"
import { okReply, read, request } from "./breakdown-reads.test-support"

const tick = async () => {
	for (let i = 0; i < 8; i++) await Promise.resolve()
}

describe("a stale failure never writes over a newer entry", () => {
	test("a rejected chain from before a publish does not fail the year loaded after it", async () => {
		let failAsk: (error: Error) => void = () => {}
		const failure = new Promise<BreakdownReply>((_resolve, reject) => {
			failAsk = reject
		})
		let openAsk: (reply: BreakdownReply) => void = () => {}
		const answer = new Promise<BreakdownReply>((resolve) => {
			openAsk = resolve
		})
		let asks = 0
		const reads = new BreakdownReads(
			async () => {
				asks++
				return asks === 1 ? failure : answer
			},
			async () => {},
		)
		const first = reads.load(request(), "token", "")
		await tick()
		reads.clear()
		const second = reads.load(request(), "token", "")
		await tick()
		failAsk(new Error("offline"))
		await tick()
		expect(reads.entry(request())).toEqual({ status: "loading" })
		openAsk(okReply())
		await Promise.all([first, second])
		expect(reads.entry(request())).toEqual({ status: "done", read })
	})
})
