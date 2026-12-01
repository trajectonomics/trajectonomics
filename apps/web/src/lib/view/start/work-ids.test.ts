import { describe, expect, test } from "bun:test"
import { nextCostId, nextIncomeId } from "./work-ids"

describe("the next income id", () => {
	test("starts at in-1 on an empty ledger", () => {
		expect(nextIncomeId([])).toBe("in-1")
	})

	test("counts one past the highest income or cost id, stored or current", () => {
		expect(nextIncomeId(["in-1", "in-4"])).toBe("in-5")
		expect(nextIncomeId(["in-1", "out-7"])).toBe("in-8")
		expect(nextIncomeId(["in-9", "in-2", "out-3"])).toBe("in-10")
	})

	test("ignores an id that is neither an income nor a cost", () => {
		expect(nextIncomeId(["dep-6", "flows.12", "in-3"])).toBe("in-4")
	})
})

describe("the next cost id", () => {
	test("counts the same one counter and gives out-N", () => {
		expect(nextCostId([])).toBe("out-1")
		expect(nextCostId(["in-1", "out-2"])).toBe("out-3")
		expect(nextCostId(["out-9", "in-2"])).toBe("out-10")
	})
})
