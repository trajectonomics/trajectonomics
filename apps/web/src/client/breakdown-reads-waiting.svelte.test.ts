import { describe, expect, test } from "bun:test"
import { BreakdownReads } from "./breakdown-reads.svelte"
import {
	failedReply,
	okReply,
	read,
	request,
	transport,
	waitingReply,
} from "./breakdown-reads.test-support"

describe("waiting and retried breakdown reads", () => {
	test("waits without a token, then sends once one arrives", async () => {
		const t = transport(waitingReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request(), null, "")
		expect(reads.entry(request())).toEqual({ status: "waiting" })
		expect(t.asked()).toHaveLength(1)
		await reads.load(request(), "token", "")
		expect(reads.entry(request())).toEqual({ status: "done", read })
		expect(t.asked()).toHaveLength(2)
	})

	test("a failed read is retried only on retry", async () => {
		const t = transport(failedReply(), okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request(), "token", "")
		expect(reads.entry(request())).toMatchObject({ status: "failed", retry: true })
		await reads.load(request(), "token", "")
		expect(t.asked()).toHaveLength(1)
		await reads.retry(request(), "token", "")
		expect(reads.entry(request())).toEqual({ status: "done", read })
		expect(t.asked()).toHaveLength(2)
	})

	test("doneFor finds a finished read of the plan and start in any year", async () => {
		const t = transport(okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request("base", 4, 2030), "token", "")
		expect(reads.doneFor("base", 4)).toEqual(read)
		expect(reads.doneFor("base", 1)).toBeNull()
		expect(reads.doneFor("other", 4)).toBeNull()
	})
})
