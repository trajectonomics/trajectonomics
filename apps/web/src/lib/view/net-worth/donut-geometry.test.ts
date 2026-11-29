import { describe, expect, test } from "bun:test"
import type { CompositionAt, DonutPart } from "./composition-at"
import { DONUT_GAP, donutLayout, donutRadii, ringArc } from "./donut-geometry"

const TURN = Math.PI * 2

function part(key: string, value: number, tone: DonutPart["tone"] = "one"): DonutPart {
	return {
		key,
		label: key,
		amount: String(value),
		tone,
		value,
	}
}

function composition(assetValues: readonly number[], debtValues: readonly number[]): CompositionAt {
	return {
		kind: "today",
		date: "2026-10-31",
		currency: "THB",
		total: "0.00",
		assets: assetValues.map((value, at) => part(`a${at}`, value)),
		debts: debtValues.map((value, at) => part(`d${at}`, value, "debt")),
		caption: "Today, 31 Oct 2026",
	}
}

describe("ringArc", () => {
	test("starts at twelve o'clock and draws clockwise", () => {
		expect(ringArc(100, 100, 80, 60, 0, Math.PI / 2)).toBe(
			"M 100.000 20.000 A 80 80 0 0 1 180.000 100.000 L 160.000 100.000 A 60 60 0 0 0 100.000 40.000 Z",
		)
	})

	test("a full turn is two half arcs and closes on itself", () => {
		const d = ringArc(100, 100, 80, 60, 0, TURN)
		expect(d.match(/ A /g)).toHaveLength(4)
		expect(d.startsWith("M 100.000 20.000 ")).toBe(true)
		expect(d).toContain("A 80 80 0 0 1 100.000 180.000")
		expect(d.endsWith("A 60 60 0 0 0 100.000 40.000 Z")).toBe(true)
		expect(ringArc(100, 100, 80, 60, 0, 0)).toBe("")
	})
})

describe("donutLayout", () => {
	test("owning more than you owe fills the outer ring and leaves the net as the remainder", () => {
		const compositionAt = composition([1214900], [184000])
		const layout = donutLayout(compositionAt, 220)
		expect(layout.outer.map((arc) => arc.tone)).toEqual(["one"])
		expect(layout.outer.some((arc) => arc.tone === "track")).toBe(false)
		expect(layout.inner.map((arc) => arc.tone)).toEqual(["debt", "net"])
		const radii = donutRadii(220)
		const netStart = (184000 / 1214900) * TURN + DONUT_GAP / 2
		expect(layout.inner[1]?.d).toBe(
			ringArc(110, 110, radii.innerOut, radii.innerIn, netStart, TURN),
		)
	})

	test("owing more than you own fills the inner ring and tracks the shortfall outside", () => {
		const layout = donutLayout(composition([100], [200]), 220)
		expect(layout.inner.map((arc) => arc.tone)).toEqual(["debt"])
		expect(layout.inner.some((arc) => arc.tone === "net")).toBe(false)
		expect(layout.outer.map((arc) => arc.tone)).toEqual(["one", "track"])
		const radii = donutRadii(220)
		expect(layout.outer[1]?.d).toBe(
			ringArc(110, 110, radii.outerOut, radii.outerIn, TURN / 2, TURN),
		)
	})

	test("zero assets leave the whole outer ring as a track", () => {
		const layout = donutLayout(composition([], [100]), 184)
		expect(layout.outer.map((arc) => arc.tone)).toEqual(["track"])
		expect(layout.inner.map((arc) => arc.tone)).toEqual(["debt"])
		expect(layout.outer[0]?.d.match(/ A /g)).toHaveLength(4)
	})

	test("an empty composition draws one empty track and no debt or net arcs", () => {
		const layout = donutLayout(composition([], []), 184)
		expect(layout.outer.map((arc) => arc.tone)).toEqual(["track"])
		expect(layout.inner).toEqual([])
	})

	test("a negative asset is listed but drawn with no arc", () => {
		const layout = donutLayout(composition([0], [50]), 220)
		expect(layout.outer.map((arc) => arc.tone)).toEqual(["track"])
		expect(layout.inner.map((arc) => arc.tone)).toEqual(["debt"])
	})
})
