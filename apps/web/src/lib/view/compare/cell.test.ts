import { describe, expect, test } from "bun:test"
import { differenceDirection, moneyDifference } from "./cell"

describe("a difference's direction", () => {
	test("reads the sign the CLI states: a positive delta is up, a negative one down", () => {
		expect(differenceDirection("12.50")).toBe("up")
		expect(differenceDirection("-12.50")).toBe("down")
	})

	test("gives a zero no direction, however the CLI writes it", () => {
		expect(differenceDirection("0.00")).toBeNull()
		expect(differenceDirection("-0.00")).toBeNull()
	})

	test("puts the direction on a stated money difference and leaves zero and a dash without one", () => {
		expect(moneyDifference("-1.00", "unused")).toMatchObject({ direction: "down" })
		expect(moneyDifference("1.00", "unused")).toMatchObject({ direction: "up" })
		expect(moneyDifference("0.00", "unused").direction).toBeUndefined()
		expect(moneyDifference(null, "unstated").direction).toBeUndefined()
	})
})
