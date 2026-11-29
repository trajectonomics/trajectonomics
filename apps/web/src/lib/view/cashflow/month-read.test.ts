import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../contract"
import { reportingRunFixture } from "./fixtures.test-support"
import { monthReadBlock } from "./month-read"

const ok: Read<ProjectionRun> = { argv: [], ok: true, data: reportingRunFixture() }
const failedRead: Read<ProjectionRun> = {
	argv: [],
	ok: false,
	error: { code: "no_projection", exitCode: 1, message: "No projection" },
}

describe("monthReadBlock", () => {
	test("an entry not yet held, and one loading, name the month being read", () => {
		const words = "Reading the year that holds Jun 2030…"
		expect(monthReadBlock(undefined, "2030-06")).toEqual({ kind: "status", message: words })
		expect(monthReadBlock({ status: "loading" }, "2030-06")).toEqual({
			kind: "status",
			message: words,
		})
	})

	test("a wait for the edit session says so", () => {
		expect(monthReadBlock({ status: "waiting" }, "2030-06")).toEqual({
			kind: "status",
			message: "Waiting for traj…",
		})
	})

	test("a failure carries the message and whether it may be retried", () => {
		expect(
			monthReadBlock({ status: "failed", message: "The demo holds…", retry: false }, "2030-06"),
		).toEqual({ kind: "failed", message: "The demo holds…", retry: false })
		expect(
			monthReadBlock({ status: "failed", message: "Try later", retry: true }, "2030-06"),
		).toEqual({
			kind: "failed",
			message: "Try later",
			retry: true,
		})
	})

	test("a refused Read is shown by ReadView, not as a year", () => {
		expect(monthReadBlock({ status: "done", read: failedRead }, "2030-06")).toEqual({
			kind: "refused",
			read: failedRead,
		})
	})

	test("a successful Read gives its run to the month's focus and body", () => {
		expect(monthReadBlock({ status: "done", read: ok }, "2030-06")).toEqual({
			kind: "span",
			read: ok,
		})
	})
})
