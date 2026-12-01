import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { CHILD, HOLDER, setupBody } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import {
	claimDefaults,
	incomeLabelDefault,
	SOCIAL_SECURITY_CHIP,
	showsSocialSecurity,
} from "./tax-defaults"

/** Another child, born in the year the test names. */
function childBorn(id: string, born: string) {
	return { ...CHILD, id, born }
}

/** The children a pair of adults claims by default. */
function claimed(body: Parameters<typeof claimDefaults>[0]) {
	const defaults = claimDefaults(body)
	return { me: defaults["me"]?.children, partner: defaults["partner"]?.children }
}

describe("the tax label a job suggests", () => {
	test("an employee's pay row and bonus are section 40(1), and their other rows are not", () => {
		for (const job of ["office", "government", "teacher", "health", "tech"] as const) {
			expect(incomeLabelDefault(job, "pay")).toBe("income.section40_1")
			expect(incomeLabelDefault(job, "bonus")).toBe("income.section40_1")
			expect(incomeLabelDefault(job, "other")).toBeNull()
		}
	})

	test("a freelancer's pay is 40(2) and a business owner's is 40(8); neither bonus is suggested", () => {
		expect(incomeLabelDefault("freelance", "pay")).toBe("income.section40_2")
		expect(incomeLabelDefault("business", "pay")).toBe("income.section40_8.general")
		expect(incomeLabelDefault("freelance", "bonus")).toBeNull()
		expect(incomeLabelDefault("business", "bonus")).toBeNull()
	})

	test("a job with no pay row, or no job at all, suggests nothing", () => {
		for (const job of [undefined, "student", "homemaker", "retired", "other"] as const) {
			expect(incomeLabelDefault(job, "pay")).toBeNull()
			expect(incomeLabelDefault(job, "bonus")).toBeNull()
		}
	})
})

describe("the children each return claims by default", () => {
	test("a single parent claims the child, with the higher rate capped at the children counted", () => {
		expect(claimDefaults(setupBody())).toEqual({
			me: { children: 1, childrenAtHigherRate: 1, parents: 0 },
		})
		expect(claimDefaults(setupBody({ people: [HOLDER, childBorn("dep-1", "2010-06")] }))).toEqual({
			me: { children: 1, childrenAtHigherRate: 0, parents: 0 },
		})
		const two = setupBody({
			people: [HOLDER, childBorn("dep-1", "2010-06"), childBorn("dep-2", "2025-06")],
		})
		expect(claimDefaults(two)["me"]).toEqual({ children: 2, childrenAtHigherRate: 1, parents: 0 })
	})

	test("a child born in 2018 is at the higher rate, and one born in 2017 is not", () => {
		expect(
			claimDefaults(setupBody({ people: [HOLDER, childBorn("dep-1", "2018-06")] }))["me"],
		).toEqual({ children: 1, childrenAtHigherRate: 1, parents: 0 })
		expect(
			claimDefaults(setupBody({ people: [HOLDER, childBorn("dep-1", "2017-06")] }))["me"],
		).toEqual({ children: 1, childrenAtHigherRate: 0, parents: 0 })
	})

	test("only a child born in the As-of year less 19 or later is counted", () => {
		expect(
			claimDefaults(setupBody({ people: [HOLDER, childBorn("dep-1", "2006-12")] }))["me"],
		).toEqual({ children: 0, childrenAtHigherRate: 0, parents: 0 })
		expect(
			claimDefaults(setupBody({ people: [HOLDER, childBorn("dep-1", "2007-01")] }))["me"],
		).toEqual({ children: 1, childrenAtHigherRate: 0, parents: 0 })
	})

	test("a married pair filing separately claims the child on each return; together claims it once", () => {
		expect(claimed(coupleBody())).toEqual({ me: 1, partner: 1 })
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]] }
		expect(claimed(coupleBody({ tax: joint }))).toEqual({ me: 1, partner: 0 })
	})

	test("an unmarried pair's child goes to the one woman, else to nobody", () => {
		expect(claimed(coupleBody({ married: undefined }))).toEqual({ me: 1, partner: 0 })
		const twoWomen = coupleBody({
			married: undefined,
			people: coupleBody().people.map((person) =>
				person.id === "partner" ? { ...person, gender: "woman" } : person,
			),
		})
		expect(claimed(twoWomen)).toEqual({ me: 0, partner: 0 })
	})

	test("nobody is claimed before the plan has an income, and no parent is ever pre-claimed", () => {
		const none = claimDefaults(
			setupBody({
				incomes: [],
				costs: [],
				people: [
					HOLDER,
					{ ...CHILD, relation: "parent", born: "1960-01" },
					childBorn("dep-2", "2021-06"),
				],
			}),
		)
		expect(none["me"]).toEqual({ children: 0, childrenAtHigherRate: 0, parents: 0 })
	})
})

describe("the social security field and its chip", () => {
	test("it shows for a section 40(1) earner whose job is not government", () => {
		expect(showsSocialSecurity("tech", ["income.section40_1"])).toBe(true)
		expect(showsSocialSecurity("office", ["income.section40_1@me"])).toBe(true)
		expect(showsSocialSecurity(undefined, ["income.section40_1"])).toBe(true)
		expect(showsSocialSecurity("government", ["income.section40_1"])).toBe(false)
		expect(showsSocialSecurity("teacher", ["income.section40_2"])).toBe(false)
	})

	test("the chip's 10500 is the figure traj's tax core applies, not one the page chose", () => {
		const core = join(import.meta.dir, "../../../../../../packages/core/tax/src/th")
		const parameters = readFileSync(join(core, "parameters.ts"), "utf8")
		const found = /socialSecurityFundCeiling:\s*([\d_]+)/.exec(parameters)
		expect(found?.[1]?.replaceAll("_", "")).toBe(SOCIAL_SECURITY_CHIP)
		const assumptions = readFileSync(join(core, "assumptions/unconfirmed-allowances.ts"), "utf8")
		expect(assumptions).toContain('"allowances.socialSecurityFundCeiling"')
	})
})
