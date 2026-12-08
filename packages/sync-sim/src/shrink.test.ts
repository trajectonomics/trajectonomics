import { describe, expect, test } from "bun:test"
import { shrinkList } from "./shrink"

describe("the shrinker", () => {
	test("it keeps the smallest list that still satisfies the predicate", () => {
		const items = Array.from({ length: 20 }, (_, index) => index)
		const keeps = (list: readonly number[]) => list.includes(3) && list.includes(17)
		expect(shrinkList(items, keeps, 400)).toEqual([3, 17])
	})

	test("a predicate nothing satisfies returns the list it was given", () => {
		expect(shrinkList([1, 2, 3], () => false, 100)).toEqual([1, 2, 3])
	})

	test("it never calls the predicate more often than its run budget", () => {
		let calls = 0
		shrinkList(
			Array.from({ length: 64 }, (_, index) => index),
			() => {
				calls += 1
				return true
			},
			5,
		)
		expect(calls).toBeLessThanOrEqual(5)
	})
})
