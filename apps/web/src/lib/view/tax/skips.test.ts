import { describe, expect, test } from "bun:test"
import { parseSkips, serializeSkips, skipKey, splitSkipped, TAX_SKIPS_KEY, withSkip } from "./skips"

interface Step {
	key: string
	state: "todo" | "done"
}

function steps(): Step[] {
	return [
		{ key: "fund:a", state: "todo" },
		{ key: "fund:b", state: "done" },
		{ key: "choose", state: "todo" },
		{ key: "claim:home", state: "todo" },
	]
}

describe("the Tax skips", () => {
	test("the storage key is the one shared by every Tax page", () => {
		expect(TAX_SKIPS_KEY).toBe("traj.taxSkips")
	})

	test("reads a list of short strings, and nothing else", () => {
		expect(parseSkips('["a|b","c|d"]')).toEqual(new Set(["a|b", "c|d"]))
		expect(parseSkips(null)).toEqual(new Set())
		expect(parseSkips("{")).toEqual(new Set())
		expect(parseSkips('{"a":1}')).toEqual(new Set())
		expect(parseSkips("[1,2]")).toEqual(new Set())
		expect(parseSkips(`["${"x".repeat(301)}"]`)).toEqual(new Set())
		expect(parseSkips(`["${"x".repeat(300)}"]`)).toEqual(new Set(["x".repeat(300)]))
	})

	test("writes the keys newest last, keeping at most 500", () => {
		const many = new Set(Array.from({ length: 502 }, (_, at) => `k${at}`))
		const written = JSON.parse(serializeSkips(many)) as string[]
		expect(written).toHaveLength(500)
		expect(written[0]).toBe("k2")
		expect(written.at(-1)).toBe("k501")
	})

	test("skips and unskips without changing the old set, with a re-skip becoming newest", () => {
		const none = new Set<string>()
		const one = withSkip(none, "a", true)
		expect(none).toEqual(new Set())
		expect(one).toEqual(new Set(["a"]))
		const two = withSkip(one, "b", true)
		expect(two).toEqual(new Set(["a", "b"]))
		expect(withSkip(two, "a", true)).toEqual(new Set(["b", "a"]))
		expect(withSkip(two, "a", false)).toEqual(new Set(["b"]))
		expect(withSkip(one, "gone", false)).toEqual(new Set(["a"]))
	})

	test("names one step's skip in one plan", () => {
		expect(skipKey("plan-1", "fund:allowance.retirement.rmf")).toBe(
			"plan-1|fund:allowance.retirement.rmf",
		)
	})

	test("never counts a done step as skipped, and counts only shown steps", () => {
		const skips = new Set([skipKey("p", "fund:a"), skipKey("p", "choose")])
		const split = splitSkipped(steps(), skips, "p")
		expect(split.shown.map((step) => step.key)).toEqual(["fund:b", "claim:home"])
		expect(split.skipped.map((step) => step.key)).toEqual(["fund:a", "choose"])
		expect(split.done).toBe(1)
		expect(split.total).toBe(2)
		expect(split.progress).toBe(0.5)
	})

	test("an empty card has no progress, and every skipped step counts none", () => {
		expect(splitSkipped([], new Set(), "p")).toEqual({
			shown: [],
			skipped: [],
			done: 0,
			total: 0,
			progress: 0,
		})
		const all = splitSkipped(
			steps().filter((step) => step.state === "todo"),
			new Set(
				steps()
					.filter((step) => step.state === "todo")
					.map((step) => skipKey("p", step.key)),
			),
			"p",
		)
		expect(all.total).toBe(0)
		expect(all.progress).toBe(0)
		expect(all.skipped).toHaveLength(3)
	})
})
