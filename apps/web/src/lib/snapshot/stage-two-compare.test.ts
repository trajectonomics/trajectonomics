import { describe, expect, test } from "bun:test"
import { stageOne } from "./fixtures.test-support"
import { checkParams, type PlanInput } from "./params"
import { planStageTwo } from "./stage-two"

const input: PlanInput = {
	asOf: "2026-10-31",
	horizon: "2060-12-31",
	scenarios: [],
	compare: null,
	birthDate: null,
	ages: [],
	monthly: false,
	carryIn: false,
	returnModel: null,
	paths: null,
	seed: null,
}

describe("stage two's compare", () => {
	test("a compare takes two names, the birth date and each age, and the Carry-in of both sides", () => {
		const params = checkParams({
			...input,
			compare: { a: "base", b: "retire-early" },
			birthDate: "1990-05-15",
			ages: [45, 60],
			carryIn: true,
		})
		if (!params.ok) throw new Error(`fixture parameters must hold: ${params.error.code}`)
		const plan = planStageTwo(params.params, stageOne("2026-10-31", ["base", "retire-early"]))
		expect(plan.compare?.argv).toEqual([
			"projection",
			"compare",
			"--as-of",
			"2026-10-31",
			"--horizon",
			"2060-12-31",
			"--birth-date",
			"1990-05-15",
			"--age",
			"45",
			"--age",
			"60",
			"--carry-in",
			"-",
			"--json",
			"--",
			"base",
			"retire-early",
		])
		expect(plan.compare?.carryInFor).toEqual(["base", "retire-early"])
	})

	test("without a compare asked for, there is no compare read", () => {
		const params = checkParams(input)
		if (!params.ok) throw new Error(`fixture parameters must hold: ${params.error.code}`)
		expect(planStageTwo(params.params, stageOne("2026-10-31", ["base"])).compare).toBeNull()
	})
})
