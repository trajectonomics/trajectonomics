import { describe, expect, test } from "bun:test"
import {
	ASSET_ICON,
	ASSET_TONE,
	accountIcon,
	accountTone,
	flowTone,
	LOAN_ICON,
	LOAN_TONE,
} from "./kind"

describe("an item card's kind", () => {
	test("an income is the success tone and an expense the accent one", () => {
		expect(flowTone("income")).toBe("in")
		expect(flowTone("expense")).toBe("out")
	})

	test("an asset is the success tone and a liability the warning one", () => {
		expect(accountTone("asset")).toBe("asset")
		expect(accountTone("liability")).toBe("debt")
		expect(accountIcon("asset")).toBe("trending-up")
		expect(accountIcon("liability")).toBe("trending-down")
	})

	test("a home or car is an asset's tone with the house icon", () => {
		expect(ASSET_TONE).toBe("asset")
		expect(ASSET_ICON).toBe("house")
	})

	test("a loan is a debt's tone with a down trend, never the warning triangle", () => {
		expect(LOAN_TONE).toBe("debt")
		expect(LOAN_ICON).toBe("trending-down")
	})
})
