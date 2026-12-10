import { describe, expect, test } from "bun:test"
import { spendingFill, useFill, useFills } from "./flow-colour"

describe("useFill", () => {
	test("tax, saving and left over keep one colour each, apart from every spending colour", () => {
		const fixed = [useFill("tax"), useFill("saving"), useFill("left-over")]
		expect(fixed).toEqual(["fill-chart-4", "fill-chart-2", "fill-accent"])
		const spending = [0, 1, 2, 3, 4, 5].map(spendingFill)
		for (const fill of fixed) expect(spending).not.toContain(fill)
	})

	test("a source is not a use, so it keeps its own fill", () => {
		for (const kind of [
			"income",
			"payout",
			"employer",
			"withdrawal",
			"drawn",
			"refund",
			"unmet",
		] as const) {
			expect(useFill(kind)).toBeNull()
		}
	})
})

describe("spendingFill", () => {
	test("six categories each get their own fill: blue and violet, then the same two at lower strengths", () => {
		const fills = [0, 1, 2, 3, 4, 5].map(spendingFill)
		expect(new Set(fills).size).toBe(6)
		for (const fill of fills) expect(fill).not.toContain("chart-5")
		expect(fills.slice(0, 3)).toEqual(["fill-chart-1", "fill-chart-3", "fill-chart-1/85"])
		// No diluted step drops under the strength that still clears 3:1 on cream for its hue.
		const floors: Readonly<Record<string, number>> = { "fill-chart-1": 75, "fill-chart-3": 70 }
		for (const fill of fills) {
			const match = /^(fill-chart-\d)(?:\/(\d+))?$/.exec(fill)
			const step = match?.[2] === undefined ? 100 : Number(match[2])
			const hue = match?.[1] ?? ""
			expect(step).toBeGreaterThanOrEqual(floors[hue] ?? 100)
		}
	})

	test("a negative place reads as the first", () => {
		expect(spendingFill(-1)).toBe("fill-chart-1")
	})
})

describe("useFills", () => {
	test("a category keeps its colour when a use of another kind comes or goes", () => {
		const without = useFills([
			{ key: "food", kind: "spending" },
			{ key: "home", kind: "spending" },
		])
		const withTax = useFills([
			{ key: "tax", kind: "tax" },
			{ key: "food", kind: "spending" },
			{ key: "home", kind: "spending" },
			{ key: "pension", kind: "saving" },
		])
		expect(withTax.get("food")).toBe(without.get("food"))
		expect(withTax.get("home")).toBe(without.get("home"))
		expect(withTax.get("tax")).toBe("fill-chart-4")
		expect(withTax.get("pension")).toBe("fill-chart-2")
	})

	test("the waterfall's Spending column shares the first category's colour", () => {
		expect(useFills([{ key: "food", kind: "spending" }]).get("food")).toBe(
			useFill("spending") ?? "",
		)
	})
})
