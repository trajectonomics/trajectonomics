import { describe, expect, test } from "bun:test"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupBody } from "./setup-fixtures.test-support"
import { filingStatus } from "./setup-tax"
import { setupTaxCommands } from "./setup-tax-argv"
import { SINGLE_TAX, taxedCoupleBody } from "./setup-tax-fixtures.test-support"

/** The tax section a plan with no income still states: a return with no claims, and no labels. */
const NO_INCOME_TAX = {
	filing: "separate" as const,
	labels: [],
	returns: [{ person: "me", claims: {} }],
}

/** The couple without a marriage stated: `married` is the only key the answers drop. */
function unmarried() {
	return coupleBody({ married: undefined })
}

/** The couple's first income, which every one-earner case keeps. */
function firstIncome() {
	const [income] = coupleBody().incomes
	if (income === undefined) throw new Error("the couple has an income")
	return income
}

/** The couple with one income, so only one of them earns. */
function oneEarner(married: boolean) {
	return coupleBody({
		married: married ? true : undefined,
		tax: { ...SINGLE_TAX, labels: [{ flow: "in-1", label: "income.section40_1" as const }] },
		incomes: [firstIncome()],
	})
}

describe("the filing status the answers derive", () => {
	// The six rows of design H §2's table, in its order.
	test("no income derives none, so there is no tax call", () => {
		expect(filingStatus(setupBody({ incomes: [], tax: NO_INCOME_TAX }))).toBeNull()
	})

	test("no partner derives single, however many incomes the one adult has", () => {
		expect(filingStatus(setupBody())).toBe("single")
	})

	test("an unmarried pair with one earner derives single", () => {
		expect(filingStatus(oneEarner(false))).toBe("single")
	})

	test("an unmarried pair with two earners derives married_separate", () => {
		expect(filingStatus(unmarried())).toBe("married_separate")
	})

	test("a married pair with one earner derives married_no_income_spouse", () => {
		expect(filingStatus(oneEarner(true))).toBe("married_no_income_spouse")
	})

	test("a married pair with two earners derives separate, or joint when the answers say so", () => {
		expect(filingStatus(coupleBody())).toBe("married_separate")
		expect(filingStatus(coupleBody({ tax: { ...SINGLE_TAX, filing: "joint" } }))).toBe(
			"married_joint",
		)
	})

	test("two earners never derive single, and an income of both makes both earners", () => {
		expect(filingStatus(unmarried())).not.toBe("single")
		const shared = coupleBody({
			married: undefined,
			incomes: [{ ...firstIncome(), owner: "shared" }],
		})
		expect(filingStatus(shared)).toBe("married_separate")
	})

	test("joint is read only for a married pair with two earners", () => {
		const joint = { ...SINGLE_TAX, filing: "joint" as const }
		expect(filingStatus(setupBody({ tax: joint }))).toBe("single")
		expect(filingStatus(oneEarner(true))).toBe("married_no_income_spouse")
		expect(filingStatus(coupleBody({ tax: joint }))).toBe("married_joint")
	})
})

describe("the tax calls a save runs", () => {
	test("a plan with income and a tax section writes a dry run and a real run", () => {
		const calls = setupTaxCommands(taxedCoupleBody())
		expect(calls.map((call) => call.argv.includes("--dry-run"))).toEqual([true, false])
	})

	test("a plan with no tax section, or no income Flow, writes no Levy", () => {
		expect(setupTaxCommands(setupBody())).toEqual([])
		expect(setupTaxCommands(setupBody({ incomes: [], tax: NO_INCOME_TAX }))).toEqual([])
	})
})
