import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../contract"
import { reportingRunFixture } from "./fixtures.test-support"
import { readBlock } from "./span-read"

const ok: Read<ProjectionRun> = { argv: [], ok: true, data: reportingRunFixture() }
const failedRead: Read<ProjectionRun> = {
	argv: [],
	ok: false,
	error: { code: "no_projection", exitCode: 1, message: "No projection" },
}

describe("readBlock", () => {
	test("an entry not yet held, and one loading, name the month being read", () => {
		const words = "Reading the year that holds Jun 2030…"
		expect(readBlock(undefined, "2030-06", null)).toEqual({ kind: "status", message: words })
		expect(readBlock({ status: "loading" }, "2030-06", null)).toEqual({
			kind: "status",
			message: words,
		})
	})

	test("a wait for the edit session says so", () => {
		expect(readBlock({ status: "waiting" }, "2030-06", null)).toEqual({
			kind: "status",
			message: "Waiting for openretire…",
		})
	})

	test("the Demo's missing months draw a quiet note, not a failure", () => {
		expect(readBlock({ status: "notInDemo" }, "2030-06", null)).toEqual({ kind: "notInDemo" })
	})

	test("a failure carries the message and whether it may be retried", () => {
		expect(
			readBlock({ status: "failed", message: "Could not read…", retry: false }, "2030-06", null),
		).toEqual({ kind: "failed", message: "Could not read…", retry: false })
		expect(
			readBlock({ status: "failed", message: "Try later", retry: true }, "2030-06", null),
		).toEqual({
			kind: "failed",
			message: "Try later",
			retry: true,
		})
	})

	test("a refused Read is shown by ReadView, not as a year", () => {
		expect(readBlock({ status: "done", read: failedRead }, "2030-06", null)).toEqual({
			kind: "refused",
			read: failedRead,
		})
	})

	test("a successful Read gives its run to the view's focus and body", () => {
		expect(readBlock({ status: "done", read: ok }, "2030-06", null)).toEqual({
			kind: "span",
			read: ok,
		})
	})

	test("a finished read held for the plan and year start serves another year before its own entry", () => {
		expect(readBlock(undefined, "2028-06", ok)).toEqual({ kind: "span", read: ok })
		expect(readBlock({ status: "loading" }, "2028-06", ok)).toEqual({ kind: "span", read: ok })
		expect(
			readBlock({ status: "failed", message: "Try later", retry: true }, "2028-06", ok),
		).toEqual({ kind: "span", read: ok })
	})
})
