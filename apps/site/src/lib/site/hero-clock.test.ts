import { describe, expect, it } from "bun:test"
import { heroUniforms } from "./hero-clock"
import { HERO_FRAGMENT } from "./hero-shader"

const TURN = Math.PI * 2
const DAY_MS = 86_400_000

/**
 * The nearest 16-bit float (IEEE 754 binary16) to `value`: the precision a phone's `mediump` runs
 * at. Bun may not ship `Math.f16round`, so the rounding is done here. Every intermediate the hash
 * test checks is a normal number well inside binary16's range, which is why the exponent is clamped
 * at -14 for the subnormal quantum.
 */
function f16(value: number): number {
	if (!Number.isFinite(value) || value === 0) return value
	const magnitude = Math.abs(value)
	const exponent = Math.floor(Math.log2(magnitude))
	if (exponent > 15) return Math.sign(value) * Number.POSITIVE_INFINITY
	const quantum = 2 ** (Math.max(exponent, -14) - 10)
	return Math.sign(value) * Math.round(magnitude / quantum) * quantum
}

/** The shader's `gc` component for one pixel axis and one grain frame, rounded at every step. */
function grainAxis(coord: number, frame: number): number {
	const scaled = f16(f16(coord) / 1.2)
	const wrapped = f16(Math.floor(scaled) % 256)
	return f16(wrapped + f16(f16(frame % 16) * 5))
}

/** The largest `gc`, dot and post-`fract` product over every pixel edge and grain frame. */
function largestHashIntermediates(): { gc: number; dot: number; product: number } {
	const axes = new Set<number>()
	for (let coord = 0; coord <= 4096; coord++) {
		for (let frame = 0; frame < 256; frame++) axes.add(grainAxis(coord, frame))
	}
	let dot = 0
	let product = 0
	for (const x of axes) {
		for (const y of axes) {
			const sum = f16(f16(x * 0.06711056) + f16(y * 0.00583715))
			dot = Math.max(dot, sum)
			product = Math.max(product, f16(52.9829189 * f16(sum % 1)))
		}
	}
	return { gc: Math.max(...axes), dot, product }
}

describe("the hero ground's clock", () => {
	it("wraps every phase into [0, 2π) for a week of wall time", () => {
		for (let nowMs = 0; nowMs <= 7 * DAY_MS; nowMs += 60_000) {
			for (const phase of heroUniforms(nowMs, 0, null).phases) {
				expect(phase).toBeGreaterThanOrEqual(0)
				expect(phase).toBeLessThan(TURN)
			}
		}
	})

	it("advances each phase smoothly across a wrap", () => {
		for (const [index, rate] of [0.21, 0.17, 0.29].entries()) {
			// A frame 5 mrad before one full turn, and the next frame 33 ms later, just after it.
			const beforeWrap = ((TURN - 0.005) / rate) * 1000
			const before = heroUniforms(beforeWrap, 0, null).phases[index]!
			const after = heroUniforms(beforeWrap + 33, 0, null).phases[index]!
			expect(before).toBeGreaterThan(TURN - 0.01)
			expect(after).toBeLessThan(0.01)
			expect(Math.abs(Math.sin(after) - Math.sin(before))).toBeLessThan(0.01)
		}
	})

	it("keeps the grain frame in [0, 256) for any frame count", () => {
		for (const frame of [
			0, 1, 15, 16, 255, 256, 257, 65_535, 1_000_000, 999_999_999, 1_000_000_000,
		]) {
			const { grain } = heroUniforms(0, frame, null)
			expect(Number.isInteger(grain)).toBe(true)
			expect(grain).toBeGreaterThanOrEqual(0)
			expect(grain).toBeLessThan(256)
		}
		for (let frame = 0; frame <= 10_000; frame += 97) {
			expect(heroUniforms(0, frame, null).grain).toBe(frame % 256)
		}
	})

	it("clamps the click age and means 9 when there is no click", () => {
		expect(heroUniforms(0, 0, null).clickAge).toBe(9)
		expect(heroUniforms(0, 0, 0).clickAge).toBe(0)
		expect(heroUniforms(0, 0, 2400).clickAge).toBeCloseTo(2.4)
		expect(heroUniforms(0, 0, 8999).clickAge).toBeCloseTo(8.999)
		expect(heroUniforms(0, 0, 9000).clickAge).toBe(9)
		expect(heroUniforms(0, 0, 1e12).clickAge).toBe(9)
		expect(heroUniforms(0, 0, -5).clickAge).toBe(0)
	})
})

describe("the hero ground's grain hash at 16-bit precision", () => {
	it("keeps every intermediate far below 65504", () => {
		const { gc, dot, product } = largestHashIntermediates()
		for (const value of [gc, dot, product]) {
			expect(Number.isFinite(value)).toBe(true)
			expect(value).toBeLessThan(65504)
		}
		// The rewrite's headroom: gc is at most 255 + 15 * 5, and the dot of two of those is under 25.
		expect(gc).toBeLessThanOrEqual(330)
		expect(dot).toBeLessThan(25)
		expect(product).toBeLessThan(53)
	})
})

describe("the hero ground's shader", () => {
	it("asks for highp when the device offers it, and mediump only as the fallback", () => {
		expect(
			HERO_FRAGMENT.startsWith(
				"#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n",
			),
		).toBe(true)
	})

	it("takes the flow time as one bounded vec3, not a growing float", () => {
		expect(HERO_FRAGMENT).toContain("uniform vec3 w;")
		expect(HERO_FRAGMENT).not.toContain("uniform float t;")
	})

	it("hashes the grain with bounded inputs", () => {
		expect(HERO_FRAGMENT).toContain("mod(f,16.)*5.")
		expect(HERO_FRAGMENT).not.toContain("43758")
		expect(HERO_FRAGMENT).not.toContain("f*7.13")
	})
})
