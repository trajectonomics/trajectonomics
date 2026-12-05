// A claim field is drawn while it applies or while its stored claim is above zero, so a stored claim can always be
// seen and cleared, and a cleared one never comes back (design H §2).
import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { CHILD } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { bodyWithTax, type TaxDrafts, taxDraftsOf, taxModel } from "./tax"
import { claimsShown, normalizeClaims } from "./tax-claims"
import { taxProblems } from "./tax-save-rules"
import { drawnClaims, higherClaim, linesWhileClaimed } from "./tax-stored"

/** A separate-filing couple whose holder's stored claims are these, with a child unless `childless`. */
function stored(claims: Record<string, string>, childless = false) {
	const body = coupleBody({
		tax: { ...COUPLE_TAX, returns: [{ person: "me", claims }, COUPLE_TAX.returns[1]!] },
	})
	if (!childless) return body
	return { ...body, costs: [], people: body.people.filter((one) => one.id !== "dep-1") }
}

/** The drafts with the holder's claims changed as the page's fields change them. */
function typed(drafts: TaxDrafts, claims: Record<string, string>): TaxDrafts {
	return { ...drafts, claims: { ...drafts.claims, me: { ...drafts.claims["me"], ...claims } } }
}

/** The drafts with the holder's salary filed as fees, which pay no social security. */
function asFees(drafts: TaxDrafts): TaxDrafts {
	return { ...drafts, kinds: { ...drafts.kinds, "in-1": "income.section40_2" } }
}

/** The holder's claims a save of these drafts sends. */
function sent(body: ReturnType<typeof coupleBody>, drafts: TaxDrafts) {
	return bodyWithTax(body, drafts).tax?.returns[0]?.claims ?? {}
}

describe("social security stored on an income that stops qualifying", () => {
	const body = stored({ socialSecurity: "10500" })

	test("sends none when the person empties the field and then changes the kind", () => {
		const drafts = asFees(typed(taxDraftsOf(body), { socialSecurity: "" }))
		expect(sent(body, drafts)).not.toHaveProperty("socialSecurity")
	})

	test("stays drawn after the kind changes first, and emptying it then sends none", () => {
		const changed = asFees(taxDraftsOf(body))
		const card = taxModel(body, changed).returns[0]
		expect(card?.showSocialSecurity).toBe(true)
		expect(card?.socialOnlyStored).toBe(true)
		expect(card?.claims["socialSecurity"]).toBe("10500")
		expect(sent(body, typed(changed, { socialSecurity: "" }))).not.toHaveProperty("socialSecurity")
	})

	test("drops its line once the person empties the field, while the field stays drawn", () => {
		const card = taxModel(body, typed(asFees(taxDraftsOf(body)), { socialSecurity: "" })).returns[0]
		expect(card?.showSocialSecurity).toBe(true)
		expect(card?.socialOnlyStored).toBe(false)
	})

	test("checks the amount typed into a field only the stored claim keeps drawn", () => {
		const broken = typed(asFees(taxDraftsOf(body)), { socialSecurity: "12,5" })
		expect(taxProblems(taxModel(body, broken)).has("tax-ss-me")).toBe(true)
	})

	test("is not drawn for a stored zero", () => {
		const zero = stored({ socialSecurity: "0.00" })
		expect(taxModel(zero, asFees(taxDraftsOf(zero))).returns[0]?.showSocialSecurity).toBe(false)
	})
})

describe("parents' claims stored after the parent left the household", () => {
	const body = stored({ parents: "1", parentHealthInsurance: "15000" })

	test("keeps parents' health insurance drawn, and emptying it sends none", () => {
		const card = taxModel(body).returns[0]
		expect(card?.showParentHealth).toBe(true)
		expect(card?.parentHealthOnlyStored).toBe(true)
		expect(card?.claims["parentHealthInsurance"]).toBe("15000")
		expect(sent(body, taxDraftsOf(body))["parentHealthInsurance"]).toBe("15000")
		const cleared = typed(taxDraftsOf(body), { parentHealthInsurance: "" })
		expect(sent(body, cleared)).not.toHaveProperty("parentHealthInsurance")
	})

	test("checks the amount typed into the stored-only parents' health insurance", () => {
		const broken = typed(taxDraftsOf(body), { parentHealthInsurance: "1,5" })
		expect(taxProblems(taxModel(body, broken)).has("tax-extra-me-parent-health")).toBe(true)
	})

	test("keeps the parents select drawn, and choosing 0 sends no claim", () => {
		expect(taxModel(body).returns[0]?.parentsOnlyStored).toBe(true)
		expect(sent(body, typed(taxDraftsOf(body), { parents: "0" }))).not.toHaveProperty("parents")
	})

	test("says nothing of a missing parent while one is in the household, whatever their age", () => {
		const young = { ...CHILD, id: "dep-2", relation: "parent" as const, born: "1990-01" }
		const people = coupleBody({ people: [...coupleBody().people, young] }).people
		const card = taxModel({ ...body, people }).returns[0]
		expect(card?.showParents).toBe(true)
		expect(card?.parentsOnlyStored).toBe(false)
		expect(card?.parentHealthOnlyStored).toBe(false)
	})
})

describe("a value typed into a field the card does not draw", () => {
	const body = stored({ socialSecurity: "10500" })
	const shownWith = (socialSecurity: string) =>
		claimsShown(body, "me", typed(taxDraftsOf(body), { socialSecurity }), {})

	test("gives way to the stored claim", () => {
		expect(shownWith("8000")["socialSecurity"]).toBe("10500")
	})

	test("never brings the stored claim back when the person emptied the field", () => {
		expect(shownWith("")).not.toHaveProperty("socialSecurity")
		expect(shownWith("  ")).not.toHaveProperty("socialSecurity")
	})
})

/** The couple with these claims on the partner's Return, and the holder's stored ones unchanged. */
function partnerStored(claims: Record<string, string>) {
	return coupleBody({
		tax: {
			...COUPLE_TAX,
			returns: [COUPLE_TAX.returns[0]!, { person: "partner", claims }],
		},
	})
}

describe("the disclosure each Return draws", () => {
	test("draws the holder's with nothing stored, and a partner's only from its own stored amount", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		expect(drawnClaims(body, "me", "married_separate", [], true)).toMatchObject({
			showExtras: true,
			extrasOnlyStored: false,
		})
		expect(drawnClaims(body, "partner", "married_separate", [], false)).toMatchObject({
			showExtras: false,
			extrasOnlyStored: false,
		})
		for (const key of [
			"lifeInsurance",
			"healthInsurance",
			"mortgageInterest",
			"parentHealthInsurance",
		]) {
			expect(
				drawnClaims(partnerStored({ [key]: "15000" }), "partner", "married_separate", [], false),
			).toMatchObject({ showExtras: true, extrasOnlyStored: true })
		}
	})

	test("draws no card for a stored zero", () => {
		const drawn = drawnClaims(
			partnerStored({ lifeInsurance: "0.00" }),
			"partner",
			"married_separate",
			[],
			false,
		)
		expect(drawn.showExtras).toBe(false)
		expect(drawn.extrasOnlyStored).toBe(false)
	})

	test("drops the stored-only line once every amount is cleared", () => {
		const drawn = drawnClaims(
			partnerStored({ parentHealthInsurance: "15000" }),
			"partner",
			"married_separate",
			[],
			false,
		)
		expect(linesWhileClaimed(drawn, { parentHealthInsurance: "15000" }).extrasOnlyStored).toBe(true)
		expect(linesWhileClaimed(drawn, { parentHealthInsurance: "" }).extrasOnlyStored).toBe(false)
	})
})

describe("the higher-rate count a chosen child count states", () => {
	const claims = { children: "2", childrenAtHigherRate: "2" }

	test("keeps the stored one when no child is left and the stored count is chosen again", () => {
		const body = stored(claims, true)
		expect(higherClaim(body, "me", "0")).toBe("0")
		expect(higherClaim(body, "me", "2")).toBe("2")
		const again = typed(taxDraftsOf(body), {
			children: "2",
			childrenAtHigherRate: higherClaim(body, "me", "2"),
		})
		expect(sent(body, again)).toMatchObject(claims)
	})

	test("keeps the stored one when fewer children are left than the stored count chosen again", () => {
		expect(higherClaim(stored(claims), "me", "2")).toBe("2")
	})

	test("follows the household's births for a count its children account for", () => {
		const body = stored({ children: "1", childrenAtHigherRate: "0" })
		expect(higherClaim(body, "me", "1")).toBe("1")
		expect(higherClaim(body, "me", "0")).toBe("0")
	})

	test("draws the line for a stored count above the children left", () => {
		const card = taxModel(stored(claims)).returns[0]
		expect(card?.childrenAboveMax).toBe(true)
		expect(card?.childrenOnlyStored).toBe(false)
	})

	test("drops the line once the count is lowered to the children left", () => {
		const body = stored(claims)
		const card = taxModel(body, typed(taxDraftsOf(body), { children: "1" })).returns[0]
		expect(card?.childrenAboveMax).toBe(false)
	})
})

describe("the zero a claim states", () => {
	test("leaves out every way of writing zero, and keeps text that only a number parser reads as zero", () => {
		for (const zero of ["0", "00", "0.", "0.00", ".0", " 0 "]) {
			expect(normalizeClaims({ socialSecurity: zero })).toEqual({})
		}
		for (const kept of ["0e5", "0x0", ".", "-0", "0.01"]) {
			expect(normalizeClaims({ socialSecurity: kept })).toEqual({ socialSecurity: kept })
		}
	})
})
