import { describe, expect, test } from "bun:test"
import { PLAN_UNITS } from "./plan-unit"

describe("PLAN_UNITS", () => {
	test("opens on With cache, then Tokens, then API $", () => {
		expect(PLAN_UNITS.map((choice) => [choice.unit, choice.label])).toEqual([
			["processed", "With cache"],
			["tokens", "Tokens"],
			["usd", "API $"],
		])
	})
})
