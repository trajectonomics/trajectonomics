import { describe, expect, test } from "bun:test"
import { cacheRateDomain } from "./cache-rate-domain"

describe("cacheRateDomain", () => {
	test("uses the full axis when there are no rates", () => {
		expect(cacheRateDomain([])).toEqual([0, 100])
	})

	test("starts at 90 when the lowest plan is close to full", () => {
		expect(cacheRateDomain([97.4])).toEqual([90, 100])
		expect(cacheRateDomain([100])).toEqual([90, 100])
	})

	test("drops the floor three points below the lowest plan", () => {
		expect(cacheRateDomain([92.5])).toEqual([89, 100])
		expect(cacheRateDomain([91.2])).toEqual([88, 100])
	})

	test("looks at the lowest of several plans", () => {
		expect(cacheRateDomain([97.4, 98.6, 92.5])).toEqual([89, 100])
	})

	test("never starts below zero", () => {
		expect(cacheRateDomain([2])).toEqual([0, 100])
		expect(cacheRateDomain([-4])).toEqual([0, 100])
	})

	test("falls back to the full axis when a rate is not a number", () => {
		expect(cacheRateDomain([Number.NaN])).toEqual([0, 100])
	})
})
