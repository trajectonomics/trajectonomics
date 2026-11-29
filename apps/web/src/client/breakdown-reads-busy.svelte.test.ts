import { describe, expect, test } from "bun:test"
import { BreakdownReads, BUSY_WAITS_MS } from "./breakdown-reads.svelte"
import { okReply, request, transport } from "./breakdown-reads.test-support"
import { BUSY_WAITS_MS as PATH_WAITS } from "./path-reads.svelte"

const BUSY = "The Dashboard is still busy with an Edit. Try this year again in a moment."
const busy = { kind: "busy" } as const

describe("a breakdown read while an Edit runs", () => {
	test("asks five times with growing waits, then says the Dashboard is busy", async () => {
		const t = transport(...Array.from({ length: 6 }, () => busy))
		const waits: number[] = []
		const reads = new BreakdownReads(t.ask, async (ms) => {
			waits.push(ms)
		})
		await reads.load(request(), "token", "")
		expect(t.asked()).toHaveLength(BUSY_WAITS_MS.length + 1)
		expect(waits).toEqual([...BUSY_WAITS_MS])
		expect(reads.entry(request())).toEqual({ status: "failed", message: BUSY, retry: true })
	})

	test("asks again after each wait once the server answers", async () => {
		const t = transport(busy, busy, okReply())
		const reads = new BreakdownReads(t.ask, async () => {})
		await reads.load(request(), "token", "")
		expect(t.asked()).toHaveLength(3)
		expect(reads.entry(request())).toMatchObject({ status: "done" })
	})

	test("uses the same waits as the path read", () => {
		expect(BUSY_WAITS_MS).toEqual(PATH_WAITS)
	})
})
