import { describe, expect, test } from "bun:test"
import { type ScenarioShow, scenarioShow } from "../contract"
import { horizonOf } from "./horizon"
import { checkParams, type PlanInput, type PlanParams } from "./params"

const input: PlanInput = {
	asOf: "2026-10-31",
	horizon: "2056-12-31",
	horizonFrom: null,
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

function paramsOf(overrides: Partial<PlanInput>): PlanParams {
	const result = checkParams({ ...input, ...overrides })
	if (!result.ok) throw new Error(`fixture parameters must hold: ${result.error.code}`)
	return result.params
}

const HOUSEHOLD = {
	schemaVersion: 2,
	people: [
		{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
		{ id: "partner", role: "partner", born: "2005-03", lifeExpectancy: 95 },
		{ id: "kid", role: "dependent", relation: "child", born: "2030-01", lifeExpectancy: 100 },
	],
	anchors: [],
	owners: [],
	lifeEnds: [
		{ person: "me", on: "2093-06-30" },
		{ person: "partner", on: "2100-03-31" },
		{ person: "kid", on: "2130-01-31" },
	],
}

function showOf(household: unknown): ScenarioShow {
	return scenarioShow.parse({
		scenario: {
			id: "id-0",
			name: "base",
			contentHash: "hash-0",
			forkedFrom: null,
			version: 1,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
			document: { currency: "THB", flows: [], accounts: [] },
			household,
			householdHash: "jcs1:sha256:def",
		},
	})
}

describe("the horizon the projection reads use", () => {
	test("is --horizon unless the caller took it from the household", () => {
		const show = showOf(HOUSEHOLD)
		expect(horizonOf(paramsOf({}), show)).toBe("2056-12-31")
	})

	test("is the latest holder or partner life end, never a dependent's", () => {
		const params = paramsOf({ horizonFrom: "household" })
		expect(horizonOf(params, showOf(HOUSEHOLD))).toBe("2100-03-31")
	})

	test("keeps --horizon when it is later than every life end", () => {
		const params = paramsOf({ horizon: "2150-12-31", horizonFrom: "household" })
		expect(horizonOf(params, showOf(HOUSEHOLD))).toBe("2150-12-31")
	})

	test("keeps --horizon when the plan has no household, or none was read", () => {
		const params = paramsOf({ horizonFrom: "household" })
		expect(horizonOf(params, showOf(null))).toBe("2056-12-31")
		expect(horizonOf(params, null)).toBe("2056-12-31")
	})

	test("skips a life end the CLI states as null, outside 0001-9998", () => {
		const params = paramsOf({ horizonFrom: "household" })
		const household = {
			...HOUSEHOLD,
			lifeEnds: [
				{ person: "me", on: null },
				{ person: "partner", on: "2100-03-31" },
			],
		}
		expect(horizonOf(params, showOf(household))).toBe("2100-03-31")
	})
})
