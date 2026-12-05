import { describe, expect, test } from "bun:test"
import { axisFit, axisFont, barLabelMetrics, labelScale, labelTop } from "./bar-label-size"

const SLOTS = [40, 49, 61, 90, 140]
const VALUE_LENGTHS = [8, 9, 12]
const EPS = 1e-9

function fits(size: number, em: number, chars: number, room: number, floor: number): void {
	if (size > floor) expect(size * em * chars).toBeLessThanOrEqual(room + EPS)
}

function checkSlot(slot: number, chars: number): void {
	const size = labelScale(slot, chars)
	fits(size.value, 0.7, chars, slot - 6, 8)
	fits(size.meta, 0.62, 11, slot - 6, 7)
	expect(size.value).toBeGreaterThanOrEqual(8)
	expect(size.meta).toBeGreaterThanOrEqual(7)
}

function checkInset(inset: number, chars: number): void {
	const size = axisFont(inset, chars)
	fits(size, 0.62, chars, inset - 8, 8)
	expect(size).toBeGreaterThanOrEqual(8)
	expect(size).toBeLessThanOrEqual(11)
}

describe("labelScale", () => {
	test("fits the longest value label and the meta line in every slot", () => {
		for (const slot of SLOTS) {
			for (const chars of VALUE_LENGTHS) checkSlot(slot, chars)
		}
	})

	test("shrinks the value label when the text is longer", () => {
		expect(labelScale(90, 12).value).toBeLessThan(labelScale(90, 8).value)
		expect(labelScale(400, 8)).toEqual({ value: 15, meta: 11 })
	})

	test("keeps a minimum size for a slot that has not been measured yet", () => {
		expect(labelScale(0, 9)).toEqual({ value: 8, meta: 7 })
		expect(labelScale(-10, 9)).toEqual({ value: 8, meta: 7 })
	})
})

describe("axisFont", () => {
	test("fits the longest tick inside the gutter when it can", () => {
		for (const inset of [20, 28, 40, 56, 90]) {
			for (const chars of [4, 6, 7]) checkInset(inset, chars)
		}
	})

	test("shrinks with a longer tick and stops at a legible maximum", () => {
		expect(axisFont(30, 7)).toBeLessThan(axisFont(30, 4))
		expect(axisFont(200, 4)).toBe(11)
		expect(axisFont(0, 6)).toBe(8)
	})
})

describe("axisFit", () => {
	test("keeps every tick inside the gutter even when the eight-pixel floor cannot fit", () => {
		for (const inset of [20, 25.5, 28, 40, 56, 90]) {
			for (const chars of [4, 5, 6, 7]) {
				const size = axisFit(inset, chars)
				// The rendered mono face is about 0.66em per character.
				expect(size * chars * 0.66).toBeLessThanOrEqual(inset + EPS)
				expect(size).toBeLessThanOrEqual(axisFont(inset, chars))
			}
		}
	})

	test("keeps the configured size when the gutter has room", () => {
		expect(axisFit(200, 4)).toBe(11)
		expect(axisFit(0, 6)).toBe(axisFont(0, 6))
	})
})

describe("labelTop", () => {
	test("scales the label's height into viewBox units", () => {
		expect(labelTop(720, 360, 15, 11, false)).toBeCloseTo(15 * 2 * 1.05 + 2, 6)
		expect(labelTop(720, 720, 15, 11, false)).toBeCloseTo(15 * 1.05 + 2, 6)
	})

	test("leaves room for the rough bar's line above the value", () => {
		const rough = labelTop(720, 360, 15, 11, true)
		expect(rough).toBeCloseTo(15 * 2 * 1.05 + 11 * 2 * 1.35 + 2, 6)
		expect(rough).toBeGreaterThan(labelTop(720, 360, 15, 11, false))
	})
})

describe("barLabelMetrics", () => {
	// A 360px phone with the page's gutters leaves the plot 328 CSS pixels wide, so the 720-unit
	// viewBox renders at about 2.2 units per pixel and the axis gutter shrinks with it.
	const PHONE_PLOT = 328
	const PHONE_TICK = [{ label: "$999.9" }]

	test("keeps every axis tick at 8 pixels or more on a phone", () => {
		const metrics = barLabelMetrics([], PHONE_TICK, 720, PHONE_PLOT)
		expect(metrics.axis).toBeGreaterThanOrEqual(8)
	})

	test("keeps the axis gutter at least 40 CSS pixels wide, with room for the tick and a gap", () => {
		const metrics = barLabelMetrics([], PHONE_TICK, 720, PHONE_PLOT)
		const gutterPx = (metrics.left * PHONE_PLOT) / 720
		const gapPx = (metrics.gap * PHONE_PLOT) / 720
		expect(gutterPx).toBeGreaterThanOrEqual(40)
		// The rendered mono face is about 0.66em per character.
		expect(metrics.axis * 6 * 0.66 + gapPx).toBeLessThanOrEqual(gutterPx)
	})
})
