import { describe, expect, test } from "bun:test"
import { DEMO } from "../what-if/fixtures.test-support"
import { monthStrip } from "./month-strip"
import { barClass, drawnSegments, segmentClass } from "./month-strip-style"
import { monthSpans } from "./span"

describe("the month strip's classes", () => {
	test("each segment is drawn as CashflowBar draws that use, with its print class", () => {
		expect(segmentClass("tax")).toBe("w-full bg-accent/20 print:bg-foreground/15")
		expect(segmentClass("spending")).toBe("w-full bg-accent/20 print:bg-foreground/15")
		expect(segmentClass("saving")).toBe("w-full bg-accent/20 print:bg-foreground/15")
		expect(segmentClass("left over")).toBe("w-full bg-accent print:bg-foreground/30")
		expect(segmentClass("came in")).toBe("w-full bg-success print:bg-foreground/30")
		expect(segmentClass("short")).toBe("w-full border-2 border-accent print:border-foreground")
	})

	test("a column stacks bottom up, a pixel apart, and a month not stated is a dotted baseline", () => {
		expect(barClass(true)).toBe("flex h-28 w-full flex-col-reverse gap-px")
		expect(barClass(false)).toBe(
			"flex h-28 w-full flex-col-reverse gap-px border-b border-dotted border-muted-foreground",
		)
	})

	test("a month draws its uses in order, and the tallest column fills the strip", () => {
		const read = DEMO.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo has a projection for base")
		const slots = monthStrip(monthSpans(read.data), 2026, 1, "2026-11", "THB", false)
		const november = slots.find((slot) => slot.month === "2026-11")
		if (november === undefined) throw new Error("the strip has November")
		const order: readonly string[] = ["tax", "spending", "saving", "left over"]
		const drawn = drawnSegments(november).map((segment) => order.indexOf(segment.key))
		expect(drawn.length).toBeGreaterThan(1)
		expect(drawn).toEqual([...drawn].sort((a, b) => a - b))
		const sums = slots.map((slot) => slot.segments.reduce((sum, one) => sum + one.height, 0))
		expect(Math.max(...sums)).toBeCloseTo(1, 10)
	})
})
