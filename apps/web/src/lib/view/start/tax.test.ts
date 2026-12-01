import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { CHILD, HOLDER, setupBody } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxDraftsOf, taxModel } from "./tax"

/** The couple's first income, which every one-earner case keeps. */
const FIRST = coupleBody().incomes[0]!

/** The couple with one income, so only one of them earns. */
function oneEarner(married: boolean) {
	return coupleBody({ married: married ? true : undefined, incomes: [FIRST] })
}

/** The couple's default answers: married, separate, two earners. */
function couple() {
	return coupleBody()
}

/** The claims one return states, or an empty record. */
function claims(body: ReturnType<typeof couple>, person: string): Readonly<Record<string, string>> {
	return taxModel(body).returns.find((ret) => ret.person === person)?.claims ?? {}
}

/** The first income's kind. */
function kindOf(body: ReturnType<typeof setupBody>): string | null {
	return taxModel(body).returns[0]?.incomes[0]?.kind ?? null
}

describe("the filing status step Tax shows", () => {
	test("no income derives none, so there is no tax call and no card", () => {
		const model = taxModel(setupBody({ incomes: [] }))
		expect(model.status).toBeNull()
		expect(model.hasIncome).toBe(false)
		expect(model.returns).toEqual([])
	})

	test("no partner derives single, with no marriage or filing question", () => {
		const model = taxModel(setupBody())
		expect(model.status).toBe("single")
		expect(model.showMarried).toBe(false)
		expect(model.showFiling).toBe(false)
	})

	test("an unmarried pair with one earner derives single, and asks only the marriage question", () => {
		const model = taxModel(oneEarner(false))
		expect(model.status).toBe("single")
		expect(model.showMarried).toBe(true)
		expect(model.showFiling).toBe(false)
		expect(model.spouseLine).toBeNull()
	})

	test("an unmarried pair with two earners files separately, and says each files their own", () => {
		const model = taxModel(coupleBody({ married: undefined }))
		expect(model.status).toBe("married_separate")
		expect(model.ownReturns).toBe(true)
		expect(model.showFiling).toBe(false)
	})

	test("a married pair with one earner gets the spouse allowance line", () => {
		const model = taxModel(oneEarner(true))
		expect(model.status).toBe("married_no_income_spouse")
		expect(model.spouseLine).toBe("Ton has no income, so Ploy gets the spouse allowance.")
		expect(model.showFiling).toBe(false)
	})

	test("a married pair with two earners picks separately by default, or together", () => {
		expect(taxModel(couple()).status).toBe("married_separate")
		expect(taxModel(couple()).showFiling).toBe(true)
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		const model = taxModel(coupleBody({ tax: joint }))
		expect(model.status).toBe("married_joint")
		expect(model.filing).toBe("joint")
		expect(model.returns.map((ret) => ret.name)).toEqual(["You two"])
	})

	test("two earners never derive single, and an income of both makes both earners", () => {
		const shared = coupleBody({
			married: undefined,
			incomes: [{ ...FIRST, owner: "shared" }],
		})
		expect(taxModel(shared).status).not.toBe("single")
		expect(taxModel(shared).returns).toHaveLength(2)
	})
})

describe("the income kinds step Tax suggests", () => {
	test("a teacher's pay and bonus are 40(1), and an income named by the person has no default", () => {
		const body = setupBody()
		expect(kindOf(body)).toBe("income.section40_1")
		expect(taxModel(body).returns[0]?.incomes[1]?.kind).toBe("income.section40_1")
		const other = setupBody({
			incomes: [{ ...body.incomes[0]!, label: "Rent" }],
		})
		expect(kindOf(other)).toBeNull()
		expect(taxModel(other).returns[0]?.incomes[0]?.missing).toBe(true)
	})

	test("a freelancer's pay is 40(2), a business owner's 40(8), and their bonuses have no default", () => {
		const body = setupBody()
		const freelance = setupBody({
			people: [{ ...HOLDER, work: "freelance" }],
			incomes: [body.incomes[0]!],
			costs: [],
		})
		expect(kindOf(freelance)).toBe("income.section40_2")
		const business = setupBody({
			people: [{ ...HOLDER, work: "business" }],
			incomes: [body.incomes[0]!],
			costs: [],
		})
		expect(kindOf(business)).toBe("income.section40_8.general")
		const bonus = setupBody({
			people: [{ ...HOLDER, work: "freelance" }],
			incomes: [body.incomes[1]!],
			costs: [],
		})
		expect(kindOf(bonus)).toBeNull()
	})

	test("a stored label wins over the job's default", () => {
		const body = setupBody({
			incomes: [setupBody().incomes[0]!],
			tax: {
				filing: "separate",
				labels: [{ flow: "in-1", label: "income.section40_2" }],
				returns: [{ person: "me", claims: {} }],
			},
		})
		expect(kindOf(body)).toBe("income.section40_2")
	})
})

describe("the claims step Tax starts each return with", () => {
	test("a married pair filing separately claims the child on each return", () => {
		expect(claims(couple(), "me")["children"]).toBe("1")
		expect(claims(couple(), "partner")["children"]).toBe("1")
	})

	test("an unmarried pair's child goes to the one woman, else to nobody", () => {
		expect(claims(coupleBody({ married: undefined }), "me")["children"]).toBe("1")
		expect(claims(coupleBody({ married: undefined }), "partner")["children"]).toBeUndefined()
	})

	test("a joint return claims the child once, and no parent is ever pre-claimed", () => {
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		expect(claims(coupleBody({ tax: joint }), "me")["children"]).toBe("1")
		const parent = { ...CHILD, id: "dep-2", relation: "parent" as const, born: "1958-02" }
		const body = coupleBody({ people: [...coupleBody().people, parent] })
		expect(claims(body, "me")["parents"]).toBeUndefined()
		expect(taxModel(body).returns[0]?.showParents).toBe(true)
	})

	test("shows no parent's field before the parent turns 60, and shows it at exactly 60", () => {
		const at59 = { ...CHILD, relation: "parent" as const, born: "1967-01" }
		const at60 = { ...CHILD, relation: "parent" as const, born: "1966-12" }
		expect(taxModel(setupBody({ people: [HOLDER, at59], costs: [] })).returns[0]?.showParents).toBe(
			false,
		)
		expect(taxModel(setupBody({ people: [HOLDER, at60], costs: [] })).returns[0]?.showParents).toBe(
			true,
		)
	})

	test("offers one child per child dependent, and 2 parents or 4 for the one-return statuses", () => {
		const body = coupleBody()
		expect(taxModel(body).returns[0]?.childrenMax).toBe(1)
		expect(taxModel(body).returns[0]?.parentsMax).toBe(2)
		expect(taxModel(coupleBody({ incomes: [FIRST], married: true })).returns[0]?.parentsMax).toBe(4)
	})

	test("shows social security on a joint return when any adult it holds qualifies", () => {
		const jobs = (holder: string, partner: string) => {
			const body = coupleBody({
				tax: null,
				incomes: coupleBody().incomes.map((income) => ({ ...income, label: "Salary" })),
				people: coupleBody().people.map((person) =>
					person.id === "me"
						? { ...person, work: holder as "government" }
						: person.id === "partner"
							? { ...person, work: partner as "office" }
							: person,
				),
			})
			const drafts = { ...taxDraftsOf(body), filing: "joint" as const }
			return taxModel(body, drafts)
		}
		expect(jobs("government", "office").returns[0]?.showSocialSecurity).toBe(true)
		expect(jobs("freelance", "government").returns[0]?.showSocialSecurity).toBe(false)
	})

	test("shows social security for a 40(1) earner whose job is not government", () => {
		expect(taxModel(couple()).returns[0]?.showSocialSecurity).toBe(true)
		const government = coupleBody({
			people: coupleBody().people.map((person) =>
				person.id === "me" ? { ...person, work: "government" as const } : person,
			),
		})
		expect(taxModel(government).returns[0]?.showSocialSecurity).toBe(false)
	})
})
