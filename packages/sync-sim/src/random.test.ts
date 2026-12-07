import { describe, expect, test } from "bun:test"
import { bytesFrom, chance, int, mix, pick, seeded, stream } from "./random"

describe("the seeded streams", () => {
	test("seed 1 gives the mulberry32 numbers it always gave", () => {
		const next = seeded(1)
		expect([next(), next(), next()]).toEqual([
			0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
		])
	})

	test("the mix of integers is a fixed function of them", () => {
		expect(mix(0)).toBe(1598169066)
		expect(mix(1, 2, 3)).toBe(393986694)
		expect(mix(1, 2, 3)).not.toBe(mix(3, 2, 1))
	})

	test("a stream is the generator of its mixed seed, so concerns do not share draws", () => {
		expect(stream(1, 2)()).toBe(seeded(mix(1, 2))())
		expect(stream(1, 2)()).not.toBe(stream(1, 3)())
	})

	test("int, chance, pick and bytes stay in range and repeat for one seed", () => {
		const draw = (rng: () => number) => [
			int(rng, 10),
			chance(rng, 0.5),
			pick(rng, ["a", "b", "c"]),
			bytesFrom(rng, 4),
		]
		expect(draw(seeded(9))).toEqual(draw(seeded(9)))
		const rng = seeded(4)
		for (let i = 0; i < 200; i++) {
			expect(int(rng, 7)).toBeLessThan(7)
		}
		expect(bytesFrom(seeded(5), 32).every((byte) => byte < 256)).toBe(true)
		expect(bytesFrom(seeded(5), 32).length).toBe(32)
	})
})
