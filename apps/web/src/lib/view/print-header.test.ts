import { describe, expect, test } from "bun:test"
import type { Snapshot } from "../contract"
import { formatDate } from "../format"
import { failedRead } from "../snapshot/fixtures.test-support"
import { printHeading, printHeadingFor, printHeadingText, printViewingMonth } from "./print-header"
import { projectionRunFixture } from "./projection/fixtures.test-support"
import type { SnapshotState } from "./state"

function ready(projection: Snapshot["reads"]["projections"][string]): SnapshotState {
	const snapshot = {
		params: { asOf: "2026-09-30" },
		reads: { projections: { base: projection } },
	} as unknown as Snapshot
	return { status: "ready", url: "/snapshot.json", snapshot }
}

describe("printHeading", () => {
	test("names the plan, the projection's As-of date and the terms in words", () => {
		const run = projectionRunFixture()
		const state = ready({ argv: [], ok: true, data: run })
		expect(printHeading(state, "base", "real", false, null)).toEqual({
			plan: "base",
			asOf: formatDate(run.asOf),
			terms: "Today's money",
			whatIf: false,
			viewing: null,
		})
	})

	test("falls back to the Snapshot's As-of date when the plan's projection failed", () => {
		const heading = printHeading(ready(failedRead(["projection"])), "base", "nominal", true, null)
		expect(heading?.asOf).toBe("30 Sep 2026")
		expect(heading && printHeadingText(heading)).toBe(
			"base · As of 30 Sep 2026 · Future money · What-if session",
		)
	})

	test("adds the viewing month in words when the page shows one other than the As-of", () => {
		const heading = printHeading(
			ready(failedRead(["projection"])),
			"base",
			"both",
			false,
			"2030-06",
		)
		expect(heading?.viewing).toBe("Jun 2030")
		expect(heading && printHeadingText(heading)).toBe(
			"base · As of 30 Sep 2026 · Future money and today's money · Viewing Jun 2030",
		)
	})

	test("is null until the Snapshot is ready and a plan is selected", () => {
		expect(printHeading({ status: "loading" }, "base", "both", false, null)).toBeNull()
		expect(printHeading(ready(failedRead(["projection"])), "", "both", false, null)).toBeNull()
	})
})

describe("printViewingMonth", () => {
	function demoState(): SnapshotState {
		const snapshot = {
			params: {
				asOf: "2026-10-31",
				horizon: "2053-12-31",
				historyDates: ["2026-09-30"],
				scenarios: ["base"],
			},
			reads: { projections: {} },
		} as unknown as Snapshot
		return { status: "ready", url: "/snapshot.json", snapshot }
	}

	test("names a month on a page that uses the date, clamped to the Snapshot's range", () => {
		expect(printViewingMonth("/tax/", demoState(), "2030-06")).toBe("2030-06")
		expect(printViewingMonth("/cash-flow/", demoState(), "2030-06")).toBe("2030-06")
		expect(printViewingMonth("/tax/", demoState(), "2099-01")).toBe("2053-12")
	})

	test("prints the Reporting year, not the month, in Year view", () => {
		expect(printViewingMonth("/cash-flow/", demoState(), "2030-06", "year", 1)).toBe("2030")
		expect(printViewingMonth("/cash-flow/", demoState(), "2030-06", "year", 4)).toBe("2030–31")
		expect(printViewingMonth("/net-worth/", demoState(), "2030-06", "year", 1)).toBe("2030-06")
		const heading = printHeadingFor(
			demoState(),
			"base",
			"both",
			false,
			"/cash-flow/",
			"2030-06",
			"year",
			1,
		)
		expect(heading !== null && printHeadingText(heading)).toContain("Viewing 2030")
	})

	test("is null on the As-of month, on a page that ignores the date, and until the figures are ready", () => {
		expect(printViewingMonth("/tax/", demoState(), "2026-10")).toBeNull()
		expect(printViewingMonth("/tax/", demoState(), "life")).toBeNull()
		expect(printViewingMonth("/projection/", demoState(), "2030-06")).toBeNull()
		expect(printViewingMonth("/tax/", { status: "loading" }, "2030-06")).toBeNull()
	})
})
