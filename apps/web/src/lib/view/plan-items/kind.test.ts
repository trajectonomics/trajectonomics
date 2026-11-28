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
		expect(flowTone("income")).toBe("success")
		expect(flowTone("expense")).toBe("accent")
	})

	test("an asset is the success tone and a liability the warning one", () => {
		expect(accountTone("asset")).toBe("success")
		expect(accountTone("liability")).toBe("warning")
		expect(accountIcon("asset")).toBe("trending-up")
		expect(accountIcon("liability")).toBe("trending-down")
	})

	test("a home or car is an asset's tone with the house icon", () => {
		expect(ASSET_TONE).toBe("success")
		expect(ASSET_ICON).toBe("house")
	})

	test("a loan is a debt's tone with a down trend, never the warning triangle", () => {
		expect(LOAN_TONE).toBe("warning")
		expect(LOAN_ICON).toBe("trending-down")
	})
})
