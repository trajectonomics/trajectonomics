import { describe, expect, test } from "bun:test"
import { flowIconOf } from "./flow-icon"

describe("a Flow card's icon", () => {
	test("an expense's category word picks its icon, ignoring case and padding", () => {
		expect(flowIconOf("expense", { category: "housing" })).toBe("house")
		expect(flowIconOf("expense", { category: " Food " })).toBe("utensils")
		expect(flowIconOf("expense", { category: "education" })).toBe("graduation-cap")
		expect(flowIconOf("expense", { category: "transport" })).toBe("car")
	})

	test("a category the page does not know draws a circle, so the card still marks one", () => {
		expect(flowIconOf("expense", { category: "pets" })).toBe("circle")
	})

	test("an expense the CLI states no category for draws none", () => {
		expect(flowIconOf("expense", {})).toBeNull()
		expect(flowIconOf("expense", { category: "  " })).toBeNull()
	})

	test("an income's earned share picks a briefcase or a key, from the field the CLI states", () => {
		expect(flowIconOf("income", { earned: true })).toBe("briefcase")
		expect(flowIconOf("income", { earned: false })).toBe("key")
		expect(flowIconOf("income", {})).toBeNull()
	})
})
