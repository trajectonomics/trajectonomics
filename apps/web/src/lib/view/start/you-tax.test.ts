import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { type SetupBody, type SetupTax, setupEditSchema } from "../../edit/setup-edit"
import { taxedCoupleBody } from "../../edit/setup-tax-fixtures.test-support"
import { removePerson } from "./you"
import { bodyWithPeople } from "./you-body"

/** The labels every taxed couple's answers state. */
const LABELS = [
	{ flow: "in-1", label: "income.section40_1" as const },
	{ flow: "in-4", label: "income.section40_1" as const },
]

/** A married pair filing separately, with the given claims on the holder's Return and the partner's plain. */
function separateClaims(claims: SetupTax["returns"][number]["claims"]): SetupTax {
	return {
		filing: "separate",
		labels: LABELS,
		returns: [
			{ person: "me", claims },
			{ person: "partner", claims: { socialSecurity: "10500" } },
		],
	}
}

/** The body a married pair's answers save once the partner is removed. */
function afterPartnerGoes(tax: SetupTax): SetupBody {
	const body = taxedCoupleBody({ tax })
	return bodyWithPeople(body, removePerson(body.people, "partner"))
}

describe("the tax after the partner is removed", () => {
	test("caps the parents a lone adult's Return claims at two", () => {
		const next = afterPartnerGoes(separateClaims({ parents: "4", socialSecurity: "10500" }))
		expect(setupEditSchema.safeParse(next).success).toBe(true)
		expect(next.tax?.returns[0]?.claims.parents).toBe("2")
	})

	test("drops the shared home-loan interest, and leaves a body the schema takes", () => {
		const next = afterPartnerGoes(
			separateClaims({ sharedMortgageInterest: "60000", socialSecurity: "10500" }),
		)
		expect(setupEditSchema.safeParse(next).success).toBe(true)
		expect(next.tax?.returns).toHaveLength(1)
		expect(next.tax?.returns[0]?.claims).not.toHaveProperty("sharedMortgageInterest")
		expect(next.tax?.returns[0]?.claims.socialSecurity).toBe("10500")
	})

	test("drops the spouse's life insurance, which one adult cannot claim", () => {
		const next = afterPartnerGoes(
			separateClaims({ spouseLifeInsurance: "9000", socialSecurity: "10500" }),
		)
		expect(setupEditSchema.safeParse(next).success).toBe(true)
		expect(next.tax?.returns[0]?.claims).not.toHaveProperty("spouseLifeInsurance")
	})
})

describe("the tax of people who did not change", () => {
	test("keeps an unmarried couple's claims exactly, even one its derived filing would not make", () => {
		const stored = coupleBody()
		delete stored.married
		const body: SetupBody = {
			...stored,
			incomes: [stored.incomes[1]!],
			tax: {
				filing: "separate",
				labels: [{ flow: "in-4", label: "income.section40_1" }],
				returns: [{ person: "me", claims: { children: "1" } }],
			},
		}
		expect(bodyWithPeople(body, body.people).tax).toEqual(body.tax)
	})

	test("keeps a taxed couple's tax exactly when only the people are saved again", () => {
		const body = taxedCoupleBody()
		expect(bodyWithPeople(body, body.people).tax).toEqual(body.tax)
	})
})
