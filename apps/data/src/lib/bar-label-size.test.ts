import { describe, expect, test } from "bun:test"
import { labelScale } from "./bar-label-size"

describe("labelScale", () => {
	test("keeps both labels inside a 56px slot", () => {
		const size = labelScale(56)
		// Eight characters at 0.6em for the value, eleven for "barely used".
		expect(size.value * 8 * 0.6).toBeLessThan(56)
		expect(size.meta * 11 * 0.6).toBeLessThan(56)
	})

	test("grows with the slot but stops at a legible maximum", () => {
		expect(labelScale(100).value).toBeGreaterThan(labelScale(60).value)
		expect(labelScale(400)).toEqual({ value: 16, meta: 12 })
	})

	test("keeps a minimum size for a slot that has not been measured yet", () => {
		expect(labelScale(0)).toEqual({ value: 9, meta: 8 })
		expect(labelScale(-10)).toEqual({ value: 9, meta: 8 })
	})
})
