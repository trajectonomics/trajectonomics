import { describe, expect, test } from "bun:test"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import type { SetupEdit } from "./setup-edit"
import { setupTaxCommands } from "./setup-tax-argv"
import { COUPLE_TAX, taxedBody, taxedCoupleBody } from "./setup-tax-fixtures.test-support"

/** The two calls of a taxed save: the dry run, and the real one. */
function calls(body: SetupEdit) {
	return setupTaxCommands(body).map((call) => call.argv)
}

/** The couple's two people, which every claim set names. */
function people() {
	const [first, second] = COUPLE_TAX.returns
	if (first === undefined || second === undefined) throw new Error("the fixture has two returns")
	return [first.person, second.person] as const
}

/** The couple's body with the first return's claims replaced. */
function withClaims(claims: Record<string, unknown>) {
	const [me, partner] = people()
	return taxedCoupleBody({
		tax: {
			...COUPLE_TAX,
			returns: [
				{ person: me, claims },
				{ person: partner, claims: {} },
			],
		},
	})
}

/** The couple's first income, which every one-earner case keeps. */
function firstIncome() {
	const [income] = coupleBody().incomes
	if (income === undefined) throw new Error("the couple has an income")
	return income
}

/** The couple with one income owned by the partner, so only the partner earns. */
function partnerEarns(married: boolean) {
	return coupleBody({
		married: married ? true : undefined,
		incomes: [{ ...firstIncome(), owner: "partner" }],
		tax: {
			...COUPLE_TAX,
			labels: [{ flow: "in-1", label: "income.section40_1" }],
			returns: [{ person: "partner", claims: { socialSecurity: "10500" } }],
		},
	})
}

describe("the save-setup tax argv", () => {
	test("a couple filing separately states each claim for its own person, each flag once per return", () => {
		const [dry, real] = calls(taxedCoupleBody())
		expect(dry).toEqual([
			"scenario",
			"tax",
			"My plan",
			"--tax",
			"th-2026",
			"--filing-status",
			"married_separate",
			"--earlier-income",
			"none",
			"--label=in-1=income.section40_1",
			"--label=in-4=income.section40_1",
			"--children",
			"me=1",
			"--children",
			"partner=1",
			"--children-at-higher-rate",
			"me=1",
			"--children-at-higher-rate",
			"partner=1",
			"--social-security",
			"me=10500",
			"--social-security",
			"partner=10500",
			"--dry-run",
			"--json",
		])
		expect(real?.at(-1)).toBe("--json")
		expect(real).not.toContain("--dry-run")
	})

	test("a single person's claims are bare, and so are the claimant's of a joint return", () => {
		const [single] = calls(taxedBody())
		expect(single).toContain("single")
		expect(single).toContain("10500")
		expect(single?.some((token) => token.startsWith("me="))).toBe(false)
		const [me] = COUPLE_TAX.returns
		const [joint] = calls(
			taxedCoupleBody({ tax: { ...COUPLE_TAX, filing: "joint", returns: [me] } }),
		)
		expect(joint).toContain("married_joint")
		expect(joint?.some((token) => token.startsWith("me="))).toBe(false)
	})

	test("a married pair's one earner states the sole earner's claims bare, whoever the holder is", () => {
		const [dry] = calls(partnerEarns(true))
		expect(dry).toContain("married_no_income_spouse")
		expect(dry).toContain("10500")
		expect(dry).not.toContain("partner=10500")
	})

	test("an unmarried pair's only earner is taken by person, not by first position", () => {
		const [partnerClaims] = COUPLE_TAX.returns.slice(1)
		const [dry] = calls(
			coupleBody({
				married: undefined,
				incomes: [{ ...firstIncome(), owner: "partner" }],
				tax: {
					...COUPLE_TAX,
					labels: [{ flow: "in-1", label: "income.section40_1" }],
					returns: [{ person: "me", claims: {} }, partnerClaims],
				},
			}),
		)
		expect(dry).toContain("single")
		expect(dry).toContain("10500")
		expect(dry?.some((token) => token.startsWith("partner="))).toBe(false)
	})

	test("a zero and an omitted field write no flag", () => {
		const [dry] = calls(
			withClaims({ children: "0", childrenAtHigherRate: "0", socialSecurity: "0.00" }),
		)
		expect(dry).not.toContain("--children")
		expect(dry).not.toContain("--children-at-higher-rate")
		expect(dry).not.toContain("--parents")
		expect(dry).not.toContain("--social-security")
	})

	test("a shared home-loan interest is one `shared=` value, never a person's", () => {
		const [dry] = calls(withClaims({ sharedMortgageInterest: "60000" }))
		expect(dry).toContain("--mortgage-interest")
		expect(dry).toContain("shared=60000")
	})
})
