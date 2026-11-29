import { describe, expect, test } from "bun:test"
import type { ScenarioShow } from "../../contract"
import { CLAIM_TITLES, claimSteps } from "./step-claims"

const SCENARIO: ScenarioShow["scenario"] = {
	id: "plan-id",
	name: "base",
	contentHash: "hash",
	forkedFrom: null,
	version: 1,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
	document: { currency: "THB", flows: [], accounts: [] },
	household: null,
	householdHash: "hash" as ScenarioShow["scenario"]["householdHash"],
}

const shown = (stated: string[], notStated: string[]): ScenarioShow["scenario"] => ({
	...SCENARIO,
	taxAllowances: { stated, notStated },
})

describe("claim steps", () => {
	test("titles one step per tax-profile group", () => {
		expect(CLAIM_TITLES).toEqual({
			family: "Claim children and parents",
			insurance: "Claim insurance premiums",
			home: "Claim home loan interest",
			giving: "Claim donations",
			social: "Claim social security",
		})
	})

	test("with nothing stated, every group is to do and names what is missing", () => {
		const steps = claimSteps(
			shown([], ["children", "disabledCare", "socialSecurity", "mortgageInterest", "donation2x"]),
			null,
			null,
		)
		expect(steps.map((step) => step.key)).toEqual([
			"claim:family",
			"claim:home",
			"claim:giving",
			"claim:social",
		])
		expect(steps.every((step) => step.state === "todo")).toBe(true)
		expect(steps.every((step) => step.href === "/settings/tax/")).toBe(true)
		expect(steps[0]?.missing).toEqual(["Children", "Relatives with a disability you care for"])
		expect(steps[3]?.missing).toEqual(["Social security paid"])
	})

	test("a group whose classes are all stated is done", () => {
		const steps = claimSteps(
			shown(["children", "parents", "disabledCare", "lifeInsurance"], ["healthInsurance"]),
			null,
			null,
		)
		expect(steps.map((step) => [step.key, step.state])).toEqual([
			["claim:family", "done"],
			["claim:insurance", "todo"],
		])
		expect(steps[0]?.missing).toEqual([])
	})

	test("a group no class names is not a step, and neither is a contribution Flow", () => {
		const steps = claimSteps(shown(["retirementContributions", "thaiEsg"], []), null, null)
		expect(steps).toEqual([])
	})

	test("no tax profile, or no document read, means no claim steps", () => {
		expect(claimSteps(null, null, null)).toEqual([])
		expect(claimSteps(SCENARIO, null, null)).toEqual([])
	})

	test("the other spouse's Return has no claim steps", () => {
		expect(claimSteps(shown([], ["children"]), "partner", "me")).toEqual([])
		expect(claimSteps(shown([], ["children"]), "me", "me")).toHaveLength(1)
	})
})
