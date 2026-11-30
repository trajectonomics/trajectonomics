import { describe, expect, test } from "bun:test"
import {
	barAriaLabel,
	barFigureText,
	barKindWords,
	barMixLines,
	barMixWords,
	barName,
	barTip,
	barValueText,
} from "./bar-words"
import type { PlanBar } from "./plan-bars"

const bar = (unit: PlanBar["unit"], tokens: number | null): PlanBar => ({
	plan: "claude",
	key: "claude:Max",
	planName: "Claude",
	tier: "Max",
	unit,
	kind: "estimate",
	tokens,
	low: null,
	high: null,
	rough: false,
	points: null,
	derived: false,
	scaledFrom: null,
	factor: null,

	mixScaled: false,
	model: null,
	mix: [],
	collecting: null,
})

describe("bar words in each unit", () => {
	test("a dollar bar's label is compact and its table cell exact", () => {
		expect(barFigureText(bar("usd", 1239.88))).toBe("$1.2K")
		expect(barValueText(bar("usd", 1239.88))).toBe("$1,239.88")
	})

	test("the hover tip names the unit", () => {
		expect(barTip(bar("usd", 46.81))).toStartWith("Claude: $46.81 at API prices.")
		expect(barTip(bar("processed", 5_000_000))).toStartWith("Claude: 5,000,000 tokens with cache.")
		expect(barTip(bar("tokens", 5_000_000))).toStartWith("Claude: 5,000,000 tokens.")
	})

	test("a plan with no figure in the unit reads a dash", () => {
		expect(barFigureText(bar("usd", null))).toBe("–")
	})

	test("names the measured tier a scaled bar came from", () => {
		const scaled = { ...bar("tokens", 20), scaledFrom: "Max", factor: 0.2 }
		expect(barName(scaled)).toBe("Claude Max")
		expect(barTip(scaled)).toContain("Estimated from Max ÷5")
	})

	test("says when our own usage mix scaled the bar", () => {
		const scaled = { ...bar("tokens", 20), scaledFrom: "Go", factor: 2, mixScaled: true }
		expect(barTip(scaled)).toContain("Estimated from Go ×2 for our model mix")
	})

	test("does not name the plan's own word twice in a tier", () => {
		const bar2 = {
			...bar("tokens", 20),
			planName: "OpenCode Go",
			tier: "Go Plus",
			scaledFrom: "Go",
		}
		expect(barName(bar2)).toBe("OpenCode Go Plus")
	})
})

describe("bar mix words", () => {
	const mixed = {
		...bar("tokens", 5_000_000),
		mix: [
			{ model: "claude-opus-5-5", share: 0.7 },
			{ model: "claude-sonnet-5-5", share: 0.24 },
			{ model: "claude-haiku-5-5", share: 0.06 },
		],
	}

	test("lists the full mix in the tooltip and the chart's spoken label", () => {
		const words = "My real mix: Opus 5.5 70%, Sonnet 5.5 24%, Haiku 5.5 6%"
		expect(barMixWords(mixed)).toBe(words)
		expect(barTip(mixed)).toContain(words)
		expect(barAriaLabel([mixed], "sevenDays")).toContain(words)
	})

	test("names the top two in the short line and counts the rest", () => {
		expect(barMixLines(mixed)).toEqual(["70% Opus 5.5", "+2 more"])
	})

	test("shows no mix line on a body cached before shape 6", () => {
		expect(barMixLines(bar("tokens", 5_000_000))).toEqual([])
		expect(barMixWords(bar("tokens", 5_000_000))).toBeNull()
	})

	test("a model bar says which windows were measured, also when scaled", () => {
		const own = {
			...bar("tokens", 2_000),
			model: "claude-opus-5-5",
			mix: [{ model: "claude-opus-5-5", share: 1 }],
		}
		const words = "Measured on windows where Opus 5.5 was at least 90% of the use"
		expect(barMixWords(own)).toBe(words)
		expect(barTip(own)).toContain(words)
		expect(barMixLines(own)).toEqual([])

		const scaled = { ...own, tier: "Pro", scaledFrom: "Max", factor: 0.2 }
		expect(barName(scaled)).toBe("Opus 5.5 on Claude Pro")
		expect(barMixWords(scaled)).toBe(words)
	})
})

describe("a barely-used bar", () => {
	test("names its few meter points and its wide range in plain words", () => {
		const rough = { ...bar("tokens", 1_000), rough: true, points: 2, low: 400, high: 1_600 }
		const words = barTip(rough)
		expect(words).toContain("Barely used")
		expect(words).toContain("meter moved only 2 points")
		expect(words).toContain("400 to 1,600")
		expect(barKindWords(rough)).toStartWith("Barely used")
		expect(barAriaLabel([rough], "sevenDays")).toContain("barely used")
		expect(barAriaLabel([rough], "sevenDays")).not.toContain("estimated at 100%")
	})

	test("says the figure could be far more when the meter never reached the top", () => {
		const rough = { ...bar("tokens", 1_000), rough: true, points: 1, low: 400, high: null }
		expect(barTip(rough)).toContain("meter moved only 1 point")
		expect(barTip(rough)).toContain("could be 400 or far more")
	})

	test("several points over a short span blame the window, not the point count", () => {
		const rough = { ...bar("tokens", 1_000), rough: true, points: 13, low: 400, high: 1_600 }
		const words = barTip(rough)
		expect(words).toContain("measured over less than a day (13 meter points)")
		expect(words).not.toContain("meter moved only")
		expect(barAriaLabel([rough], "sevenDays")).toContain(
			"barely used: measured over less than a day (13 meter points)",
		)
	})

	test("a scaled rough bar leads with the measured tier it came from", () => {
		const rough = {
			...bar("tokens", 1_000),
			rough: true,
			points: 2,
			low: 800,
			high: 1_200,
			scaledFrom: "Max",
			factor: 0.2,
		}
		expect(barTip(rough)).toStartWith(
			"Claude Max: 1,000 tokens. Estimated from Max ÷5. Barely used:",
		)
	})
})
