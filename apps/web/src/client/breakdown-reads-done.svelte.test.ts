import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../lib/contract"
import { BreakdownReads } from "./breakdown-reads.svelte"
import { okReply, read, request } from "./breakdown-reads.test-support"

const UNREACHABLE = "The Dashboard could not reach openretire. Try again."
const failedRead: Read<ProjectionRun> = {
	argv: [],
	ok: false,
	error: { code: "x", exitCode: 1, message: "No." },
}

describe("the tab's finished reads", () => {
	test("doneFor does not match another year start's plan prefix", async () => {
		const reads = new BreakdownReads(
			async () => okReply(),
			async () => {},
		)
		await reads.load(request("base", 10, 2030), "token", "")
		expect(reads.doneFor("base", 1)).toBeNull()
		expect(reads.doneFor("base", 10)).toEqual(read)
	})

	test("doneFor returns only a successful read", async () => {
		const bad = new BreakdownReads(
			async () => ({ kind: "read", read: failedRead }),
			async () => {},
		)
		await bad.load(request("base", 4, 2030), "token", "")
		expect(bad.doneFor("base", 4)).toBeNull()
		const good = new BreakdownReads(
			async () => okReply(),
			async () => {},
		)
		await good.load(request("base", 4, 2030), "token", "")
		expect(good.doneFor("base", 4)).toEqual(read)
	})

	test("a rejected transport fails that year and later reads still run", async () => {
		const asked: number[] = []
		const reads = new BreakdownReads(
			async (r) => {
				asked.push(r.year)
				if (r.year === 2030) throw new Error("offline")
				return okReply()
			},
			async () => {},
		)
		await reads.load(request("base", 1, 2030), "token", "")
		expect(reads.entry(request("base", 1, 2030))).toEqual({
			status: "failed",
			message: UNREACHABLE,
			retry: true,
		})
		await reads.load(request("base", 1, 2031), "token", "")
		expect(reads.entry(request("base", 1, 2031))).toEqual({ status: "done", read })
		expect(asked).toEqual([2030, 2031])
	})
})
