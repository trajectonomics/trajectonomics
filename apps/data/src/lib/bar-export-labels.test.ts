import { describe, expect, test } from "bun:test"
import { exportSvg } from "./bar-export"
import { exportLabelLines } from "./bar-export-labels"
import type { ExportOptions } from "./bar-export-parts"
import type { PlanBar } from "./plan-bars"

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "claude",
		key: "claude:Max",
		planName: "Claude",
		tier: "Max",
		unit: "tokens",
		kind: "estimate",
		tokens: 1200,
		low: 800,
		high: 2000,
		rough: false,
		points: 4,
		derived: false,
		scaledFrom: null,
		factor: null,
		mixScaled: false,
		model: "claude-opus-5-5",
		mix: [],
		collecting: null,
		...overrides,
	}
}

function options(): ExportOptions {
	return {
		title: "My real mix · a week · With cache",
		subtitle: "As of 2026-11-30 · my real usage, not a benchmark",
		source: "trajectonomics.com/data",
		notes: [],
		colours: {
			background: "#ffffff",
			foreground: "#0a0a0a",
			muted: "#525252",
			grid: "#e5e5e5",
			ink: () => "#d97757",
		},
	}
}

/** The long names a reader actually meets, as synthetic bars. */
const LONG_BARS: PlanBar[] = [
	bar({
		plan: "meta",
		key: "meta:Maximum",
		planName: "Meta",
		tier: "Maximum Usage",
		model: "Meta (Muse)",
	}),
	bar({
		plan: "google",
		key: "google:Ultra",
		planName: "Antigravity",
		tier: "Google AI Ultra 20x",
		model: null,
	}),
	bar({
		plan: "opencode",
		key: "opencode:Plus",
		planName: "OpenCode Go",
		tier: "Plus",
		model: null,
	}),
	bar({
		plan: "gemini",
		key: "gemini:Tiered",
		planName: "Google AI",
		tier: "Gemini 4 Hydrogen Tiered",
		model: "gemini-4-hydrogen-tiered",
	}),
]

describe("exportLabelLines", () => {
	test("a model bar reads model, plan, then the whole tier", () => {
		expect(exportLabelLines(LONG_BARS[0] as PlanBar)).toEqual([
			"Meta (Muse)",
			"Meta",
			"Maximum Usage",
		])
	})

	test("a mixed bar reads plan, then the whole tier, with no plan line twice", () => {
		expect(exportLabelLines(LONG_BARS[1] as PlanBar)).toEqual([
			"Antigravity",
			"Google AI Ultra 20x",
		])
		expect(exportLabelLines(LONG_BARS[2] as PlanBar)).toEqual(["OpenCode Go", "Plus"])
	})

	test("never cuts a word and keeps each tier whole", () => {
		for (const item of LONG_BARS) {
			const lines = exportLabelLines(item)
			const whole = lines.every((line) => line.split(" ").every((word) => word.length > 0))
			expect(whole).toBe(true)
			if (item.tier !== null) expect(lines).toContain(item.tier)
		}
	})

	test("the PNG's SVG carries every full tier and widens to hold them", () => {
		const svg = exportSvg(LONG_BARS, options())
		for (const item of LONG_BARS) {
			if (item.tier !== null) expect(svg).toContain(`>${item.tier}</text>`)
		}
		const width = Number(/width="(\d+)"/.exec(svg)?.[1])
		expect(width).toBeGreaterThan(720)
	})
})
