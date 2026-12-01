import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { bodyWithTax, taxDraftsOf, taxModel } from "./tax"

/** The couple's first income, which the one-earner case keeps. */
const FIRST = coupleBody().incomes[0]!

/** The couple with one income, so only one of them earns. */
function oneEarner(married: boolean) {
	return coupleBody({ married: married ? true : undefined, incomes: [FIRST] })
}

describe("the body a Tax save sends", () => {
	test("an unchanged save rebuilds the stored body exactly, married, a donation and all", () => {
		const stored = coupleBody({
			tax: {
				...COUPLE_TAX,
				returns: [
					{
						person: "me",
						claims: { ...COUPLE_TAX.returns[0]!.claims, donation1x: "5000" },
					},
					COUPLE_TAX.returns[1]!,
				],
			},
		})
		const built = bodyWithTax(stored, taxDraftsOf(stored))
		expect(built).toEqual(stored)
		expect(built.married).toBe(true)
		expect(built.tax?.returns[0]?.claims["donation1x"]).toBe("5000")
	})

	test("leaves a value typed this visit into a field no longer shown out of the card and the body", () => {
		const body = coupleBody({ tax: null })
		const drafts = taxDraftsOf(body)
		const hidden = {
			...drafts,
			kinds: { ...drafts.kinds, "in-1": "income.section40_2" },
			claims: { ...drafts.claims, me: { ...drafts.claims["me"], socialSecurity: "12,5" } },
		}
		const model = taxModel(body, hidden)
		expect(model.returns[0]?.showSocialSecurity).toBe(false)
		expect(model.returns[0]?.claims["socialSecurity"]).toBeUndefined()
		expect(bodyWithTax(body, hidden).tax?.returns[0]?.claims["socialSecurity"]).toBeUndefined()
	})

	test("returns a cleared child to nothing, never to the status's default again", () => {
		const body = coupleBody({
			tax: {
				...COUPLE_TAX,
				returns: [{ person: "me", claims: { socialSecurity: "10500" } }, COUPLE_TAX.returns[1]!],
			},
		})
		const claims = taxModel(body).returns[0]?.claims ?? {}
		expect(claims["children"]).toBeUndefined()
		expect(taxModel(body).returns[0]?.childrenClaim).toBe(0)
	})

	test("sends a zero as no claim at all", () => {
		const body = coupleBody({ tax: null })
		const drafts = taxDraftsOf(body)
		const zero = {
			...drafts,
			claims: { ...drafts.claims, me: { ...drafts.claims["me"], socialSecurity: "0" } },
		}
		expect(bodyWithTax(body, zero).tax?.returns[0]?.claims["socialSecurity"]).toBeUndefined()
	})

	test("takes the filing from the derived status, never from a joint draft on one earner", () => {
		const body = oneEarner(true)
		const drafts = { ...taxDraftsOf(body), filing: "joint" as const }
		expect(bodyWithTax(body, drafts).tax?.filing).toBe("separate")
	})

	test("a plan with no income states no tax section", () => {
		const body = coupleBody({ incomes: [] })
		expect(bodyWithTax(body, taxDraftsOf(body)).tax).toBeNull()
	})

	test("restores a stored amount when the field it was typed into hides, and clears only an unstored one", () => {
		const body = coupleBody({
			tax: {
				...COUPLE_TAX,
				returns: [
					{ person: "me", claims: { socialSecurity: "9000.50" } },
					{ person: "partner", claims: {} },
				],
			},
		})
		const drafts = taxDraftsOf(body)
		const typed = {
			...drafts,
			kinds: { ...drafts.kinds, "in-1": "income.section40_2" },
			claims: { ...drafts.claims, me: { ...drafts.claims["me"], socialSecurity: "8000" } },
		}
		const built = bodyWithTax(body, typed)
		expect(taxModel(body, typed).returns[0]?.showSocialSecurity).toBe(false)
		expect(built.tax?.returns[0]?.claims["socialSecurity"]).toBe("9000.50")
	})

	test("keeps a stored child claim's select after the child leaves, and setting 0 sends no claim", () => {
		const stored = {
			...COUPLE_TAX,
			returns: [
				{ person: "me", claims: { children: "1", childrenAtHigherRate: "1" } },
				{ person: "partner", claims: { children: "1", childrenAtHigherRate: "1" } },
			],
		}
		const body = coupleBody({
			people: coupleBody().people.filter((one) => one.id !== "dep-1"),
			costs: [],
			tax: stored,
		})
		const model = taxModel(body)
		expect(model.returns[0]?.childrenMax).toBe(0)
		expect(model.returns[0]?.childrenStored).toBe(1)
		expect(model.returns[0]?.childrenOnlyStored).toBe(true)
		expect(model.returns[0]?.claims["children"]).toBe("1")
		const drafts = taxDraftsOf(body)
		const zero = {
			...drafts,
			claims: {
				me: { ...drafts.claims["me"], children: "0", childrenAtHigherRate: "0" },
				partner: { ...drafts.claims["partner"], children: "0", childrenAtHigherRate: "0" },
			},
		}
		const built = bodyWithTax(body, zero)
		expect(built.tax?.returns[0]?.claims).not.toHaveProperty("children")
		expect(built.tax?.returns[1]?.claims).not.toHaveProperty("children")
	})

	test("a drafted choice of together rewrites the one return and keeps the rest", () => {
		const stored = coupleBody()
		const drafts = { ...taxDraftsOf(stored), filing: "joint" as const }
		const built = bodyWithTax(stored, drafts)
		expect(built.tax?.filing).toBe("joint")
		expect(built.tax?.returns.map((ret) => ret.person)).toEqual(["me"])
		expect(built.incomes).toEqual(stored.incomes)
	})
})
