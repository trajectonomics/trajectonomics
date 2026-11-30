import { describe, expect, it } from "bun:test"
import type { IconElement } from "../src/icons/names"
import { checkGeometry, rasterise } from "./icon-geometry"

const PLAIN: IconElement = ["path", { d: "M8 4H16V19H8Z" }]
const ACCENT: IconElement = ["path", { class: "accent", d: "M10 2H14V4H10Z" }]
const BASELINE: IconElement = ["rect", { x: "8", y: "20.5", width: "8", height: "1.5" }]

const passing: readonly IconElement[] = [PLAIN, ACCENT, BASELINE]

function object(path: string, baseline: IconElement = BASELINE): readonly IconElement[] {
	return [["path", { d: path }], ACCENT, baseline]
}

describe("icon geometry", () => {
	it("accepts an object with a bottom at 19, an exact footprint and a small accent", () => {
		expect(checkGeometry("house", passing, false)).toEqual([])
	})

	it("G1 rejects ink outside the live area", () => {
		expect(checkGeometry("house", object("M1 4H16V19H1Z"), false)).toContain(
			"ink outside live area",
		)
	})

	it("G2a rejects object ink below 19", () => {
		expect(checkGeometry("house", object("M8 4H16V20H8Z"), false)).toContain("object below 19")
	})

	it("G2b names an object bottom above 19", () => {
		expect(checkGeometry("house", object("M8 4H16V18H8Z"), false)).toContain("object bottom 18")
	})

	it("G2b lets a pointed bottom end at 18", () => {
		expect(checkGeometry("star", object("M8 4H16V18H8Z"), false)).not.toContain("object bottom 18")
		expect(checkGeometry("star", object("M8 4H16V17H8Z"), false)).toContain("object bottom 17")
	})

	it("G2c compares the baseline span with the object footprint", () => {
		expect(
			checkGeometry(
				"house",
				object("M8 4H16V19H8Z", ["rect", { x: "8", y: "20.5", width: "10", height: "1.5" }]),
				false,
			),
		).toContain("baseline 8..18 vs object 8..16")
	})

	it("G3 measures the accent share of object ink", () => {
		const tooMuch: readonly IconElement[] = [
			["path", { d: "M8 8H16V19H8Z" }],
			["path", { class: "accent", d: "M8 2H16V8H8Z" }],
			BASELINE,
		]
		expect(checkGeometry("house", tooMuch, false)).toContain("accent 35.3%")
	})

	it("G3 gives the data icons a larger accent allowance", () => {
		expect(checkGeometry("calendar", passing, false)).toEqual([])
	})

	it("G4 measures the centre of a control's bounding box", () => {
		expect(checkGeometry("plus", [["path", { d: "M4 9H20V11H4Z" }]], true)).toContain(
			"control centre 12,10",
		)
	})

	it("G5 finds a part hidden entirely inside another", () => {
		const hidden: IconElement = ["path", { d: "M10 8H14V14H10Z" }]
		expect(checkGeometry("house", [PLAIN, hidden, ACCENT, BASELINE], false)).toContain(
			"dead part 1",
		)
	})

	it("G5 finds an accent drawn on top of other ink", () => {
		const onInk: IconElement = ["path", { class: "accent", d: "M10 8H14V14H10Z" }]
		expect(checkGeometry("house", [PLAIN, onInk, BASELINE], false)).toContain("accent on ink 100%")
	})

	it("cuts an even-odd hole out of a path on the raster grid", () => {
		const holed: readonly IconElement[] = [
			["path", { "fill-rule": "evenodd", d: "M8 4H16V19H8Z M10 8H14V14H10Z" }],
			ACCENT,
			BASELINE,
		]
		const side = 96
		const { union, parts } = rasterise(holed)
		expect(union.has(20 * side + 32)).toBe(true) // x 8.125, y 5.125: ring
		expect(union.has(44 * side + 44)).toBe(false) // x 11.125, y 11.125: hole
		expect(parts[0]?.has(44 * side + 44)).toBe(false)
		expect(checkGeometry("house", holed, false)).toEqual([])
	})
})
