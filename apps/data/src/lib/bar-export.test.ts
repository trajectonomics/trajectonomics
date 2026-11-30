import { describe, expect, test } from "bun:test"
import { exportSvg } from "./bar-export"
import type { ExportOptions } from "./bar-export-parts"
import { barFigureText } from "./bar-words"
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

function options(notes: string[] = []): ExportOptions {
	return {
		title: "Single-model limit · a week · With cache",
		subtitle: "As of 2026-11-30 · my real usage, not a benchmark",
		source: "trajectonomics.com/data",
		notes,
		colours: {
			background: "#ffffff",
			foreground: "#0a0a0a",
			muted: "#525252",
			grid: "#e5e5e5",
			ink: (plan) => (plan === "claude" ? "#d97757" : "#171717"),
		},
	}
}

/** An SVG is XML: every opening tag has a matching close in LIFO order. */
function expectBalanced(svg: string): void {
	const stack: string[] = []
	for (const match of svg.matchAll(/<\/?[a-zA-Z][^>]*>/g)) {
		const tag = match[0]
		if (tag.startsWith("</")) {
			expect(stack.pop()).toBe(tag.slice(2, -1))
		} else if (!tag.endsWith("/>")) {
			stack.push(tag.slice(1, -1).split(/\s/)[0] ?? "")
		}
	}
	expect(stack).toEqual([])
}

describe("exportSvg", () => {
	test("is a self-contained XML document", () => {
		const svg = exportSvg([bar()], options())
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
		expect(svg.endsWith("</svg>")).toBe(true)
		expect(svg).toContain('font-family="ui-sans-serif, system-ui, sans-serif"')
		expect(svg.includes("var(")).toBe(false)
		expect(svg).not.toContain("<foreignObject")
		expectBalanced(svg)
	})

	test("draws every bar's figure with the chart's own words", () => {
		const bars = [bar(), bar({ plan: "cursor", planName: "Cursor", tokens: 2500 })]
		const svg = exportSvg(bars, options())
		for (const item of bars) expect(svg).toContain(`${barFigureText(item)}</text>`)
		expect(svg).toContain("Opus 5.5")
		expect(svg).toContain("Claude Max")
	})

	test("writes the title, subtitle, notes and source", () => {
		const svg = exportSvg([bar()], options(["Checkered: scaled from the tier we measured"]))
		expect(svg).toContain("Single-model limit · a week · With cache")
		expect(svg).toContain("As of 2026-11-30 · my real usage, not a benchmark")
		expect(svg).toContain("Checkered: scaled from the tier we measured")
		expect(svg).toContain(">trajectonomics.com/data</text>")
	})

	test("adds a checker only when a bar scales from a tier", () => {
		expect(exportSvg([bar()], options())).not.toContain("<pattern")
		const scaled = exportSvg([bar({ scaledFrom: "Pro" })], options())
		expect(scaled).toContain("<pattern")
		expect(scaled).toContain("url(#limit-checker-0)")
	})

	test("fades and dashes a rough bar, and names it above the figure", () => {
		const svg = exportSvg([bar({ rough: true })], options())
		expect(svg).toContain('fill-opacity="0.45"')
		expect(svg).toContain('stroke-dasharray="4 3"')
		expect(svg).toContain(">barely used</text>")
	})

	test("points an open estimate's whisker at the top", () => {
		const svg = exportSvg([bar({ high: null })], options())
		expect(svg).toContain("<polygon")
	})

	test("escapes text that would break XML", () => {
		const svg = exportSvg(
			[bar({ planName: "A & B <C>", model: "model<1>" })],
			options(["A & B <C>"]),
		)
		expect(svg).toContain("A &amp; B &lt;C&gt;")
		expect(svg).toContain("model&lt;1&gt;")
		expectBalanced(svg)
	})

	test("grows wider as bars are added", () => {
		const width = (svg: string): number => Number(/width="(\d+)"/.exec(svg)?.[1])
		const few = width(exportSvg([bar()], options()))
		const many = width(
			exportSvg(
				Array.from({ length: 14 }, (_, index) =>
					bar({ plan: `plan${index}`, key: `plan${index}:Pro`, tokens: 100 + index }),
				),
				options(),
			),
		)
		expect(few).toBe(720)
		expect(many).toBe(14 * 64 + 96)
	})
})
