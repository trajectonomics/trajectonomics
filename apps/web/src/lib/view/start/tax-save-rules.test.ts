import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxDraftsOf, taxModel } from "./tax"
import { taxAmountProblem, taxFocusId, taxProblems } from "./tax-save-rules"
import { TAX_FREE } from "./tax-words"

describe("the optional amounts step Tax reads", () => {
	test("takes an empty amount, a plain amount and a grouped one", () => {
		expect(taxAmountProblem("")).toBeNull()
		expect(taxAmountProblem(undefined)).toBeNull()
		expect(taxAmountProblem("10500")).toBeNull()
		expect(taxAmountProblem("12,000.50")).toBeNull()
	})

	// Dropping the comma would send 900050 instead of 9000.50.
	test("refuses a decimal comma, a minus, more than 2 places and too many digits", () => {
		expect(taxAmountProblem("9000,50")).toBe("Enter an amount such as 12500 or 12500.50.")
		expect(taxAmountProblem("-5")).toBe("Enter an amount above zero, with no minus sign.")
		expect(taxAmountProblem("12.345")).toBe("Use at most 2 decimal places.")
		expect(taxAmountProblem("1234567890123456")).toBe("That number is too large.")
	})
})

describe("the focus a Tax problem moves", () => {
	test("lands a kind problem on its row's Change control, and every other problem on its field", () => {
		expect(taxFocusId("tax-kind-me-in-1")).toBe("tax-change-me-in-1")
		expect(taxFocusId("tax-ss-me")).toBe("tax-ss-me")
		expect(taxFocusId("tax-extra-me-life")).toBe("tax-extra-me-life")
	})
})

describe("the field messages a Tax Next shows", () => {
	test("names each card's own row for a shared income, the holder's first", () => {
		const shared = { ...coupleBody().incomes[0]!, label: "Rent", owner: "shared" as const }
		const model = taxModel(coupleBody({ tax: null, incomes: [shared] }))
		const ids = [...taxProblems(model).keys()]
		expect(ids).toEqual(["tax-kind-me-in-1", "tax-kind-partner-in-1"])
		expect(ids.map(taxFocusId)).toEqual(["tax-change-me-in-1", "tax-change-partner-in-1"])
	})

	test("names an income whose kind nobody chose, and refuses Tax-free", () => {
		const body = setupBody({ incomes: [{ ...setupBody().incomes[0]!, label: "Rent" }] })
		expect(taxProblems(taxModel(body)).get("tax-kind-me-in-1")).toBe(
			"Choose how Rent is taxed, or skip.",
		)
		const free = taxModel(body, { ...taxDraftsOf(body), kinds: { "in-1": TAX_FREE } })
		expect(taxProblems(free).get("tax-kind-me-in-1")).toBe(
			"openretire can't leave one income out of tax yet. Skip tax for now.",
		)
	})

	test("marks a social security amount a decimal comma broke on its own field", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		const drafts = taxDraftsOf(body)
		const broken = {
			...drafts,
			claims: { ...drafts.claims, me: { ...drafts.claims["me"], socialSecurity: "9000,50" } },
		}
		expect(taxProblems(taxModel(body, broken)).get("tax-ss-me")).toBe(
			"Enter an amount such as 12500 or 12500.50.",
		)
	})

	test("asks no parents' health insurance without a parent, and takes a zero amount", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		const drafts = taxDraftsOf(body)
		const zero = {
			...drafts,
			claims: {
				...drafts.claims,
				me: { ...drafts.claims["me"], socialSecurity: "0", parentHealthInsurance: "1,5" },
			},
		}
		const problems = taxProblems(taxModel(body, zero))
		expect(problems.has("tax-ss-me")).toBe(false)
		expect(problems.has("tax-extra-me-parent-health")).toBe(false)
	})

	test("marks a partner's stored disclosure on the partner's own field", () => {
		const body = coupleBody({
			tax: {
				...COUPLE_TAX,
				returns: [
					COUPLE_TAX.returns[0]!,
					{
						person: "partner",
						claims: { ...COUPLE_TAX.returns[1]!.claims, parentHealthInsurance: "15000" },
					},
				],
			},
		})
		const drafts = taxDraftsOf(body)
		const broken = {
			...drafts,
			claims: {
				...drafts.claims,
				partner: { ...drafts.claims["partner"], parentHealthInsurance: "1,5" },
			},
		}
		const problems = taxProblems(taxModel(body, broken))
		expect(problems.get("tax-extra-partner-parent-health")).toBe(
			"Enter an amount such as 12500 or 12500.50.",
		)
		expect(problems.has("tax-extra-me-parent-health")).toBe(false)
	})
})
