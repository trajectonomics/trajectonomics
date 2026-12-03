import { describe, expect, test } from "bun:test"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupEditSchema } from "./setup-edit"
import { setupBody } from "./setup-fixtures.test-support"
import { claimantOf } from "./setup-tax"
import { COUPLE_TAX, SINGLE_TAX, taxedBody } from "./setup-tax-fixtures.test-support"

/** Every refusal the schema states for one body. */
function issuesOf(body: Record<string, unknown>) {
	return setupEditSchema.safeParse(body).error?.issues ?? []
}

/** The path the first refusal names. */
function pathOf(body: Record<string, unknown>): PropertyKey[] | undefined {
	return issuesOf(body)[0]?.path
}

/** The single person's body with its tax section changed. */
function withTax(tax: Record<string, unknown>): Record<string, unknown> {
	return { ...setupBody(), tax }
}

/** The couple's body with one income owned by the partner, so only the partner earns. */
function partnerOnly(married: boolean): Record<string, unknown> {
	const body = coupleBody(married ? {} : { married: undefined })
	const [income] = body.incomes
	if (income === undefined) throw new Error("the couple has an income")
	return { ...body, incomes: [{ ...income, owner: "partner" }] }
}

/** The couple's tax section with the given Returns and filing. */
function coupleTax(returns: unknown, filing: "separate" | "joint" = "separate") {
	return { ...COUPLE_TAX, filing, returns }
}

/** A claim set with shared home-loan interest and nothing else. */
const SHARED = [{ person: "me", claims: { sharedMortgageInterest: "80000" } }]

describe("the save-setup tax section", () => {
	test("takes a labelled, claimed section, and refuses an unknown field", () => {
		expect(setupEditSchema.safeParse(taxedBody()).success).toBe(true)
		expect(pathOf(withTax({ ...SINGLE_TAX, surprise: true }))).toEqual(["tax"])
	})

	test("labels every income Flow, and refuses a missing one at tax.labels", () => {
		const [first] = SINGLE_TAX.labels
		expect(pathOf(withTax({ ...SINGLE_TAX, labels: [first] }))).toEqual(["tax", "labels"])
	})

	test("a label names an income Flow of the body, and is one openretire reads", () => {
		const unknownFlow = [...SINGLE_TAX.labels, { flow: "out-2", label: "income.section40_1" }]
		expect(pathOf(withTax({ ...SINGLE_TAX, labels: unknownFlow }))).toEqual([
			"tax",
			"labels",
			2,
			"flow",
		])
		const unknownLabel = SINGLE_TAX.labels.map((entry) =>
			entry.flow === "in-1" ? { ...entry, label: "income.nope" } : entry,
		)
		expect(pathOf(withTax({ ...SINGLE_TAX, labels: unknownLabel }))).toEqual([
			"tax",
			"labels",
			0,
			"label",
		])
	})

	test("a return names an adult, and a repeated person is refused at their second Return", () => {
		const returns = [...SINGLE_TAX.returns, { person: "dep-1", claims: {} }]
		expect(pathOf(withTax({ ...SINGLE_TAX, returns }))).toEqual(["tax", "returns", 1, "person"])
		const [me] = SINGLE_TAX.returns
		const repeated = withTax({ ...SINGLE_TAX, returns: [me, me] })
		expect(pathOf(repeated)).toEqual(["tax", "returns", 1, "person"])
		expect(issuesOf(repeated)[0]?.message).toBe("a repeated Return person")
	})

	test("a claim is a count or an amount openretire reads, and the filing is separate or joint", () => {
		const returns = [{ ...SINGLE_TAX.returns[0], claims: { children: "two" } }]
		expect(pathOf(withTax({ ...SINGLE_TAX, returns }))).toEqual([
			"tax",
			"returns",
			0,
			"claims",
			"children",
		])
		expect(pathOf(withTax({ ...SINGLE_TAX, filing: "together" }))).toEqual(["tax", "filing"])
	})

	test("a joint filing is accepted on any answers, and read only for a married pair of two earners", () => {
		expect(setupEditSchema.safeParse(withTax({ ...SINGLE_TAX, filing: "joint" })).success).toBe(
			true,
		)
	})

	test("a one-return filing refuses another Return that still carries a claim", () => {
		const oneEarner = {
			...partnerOnly(true),
			tax: {
				...coupleTax(COUPLE_TAX.returns),
				labels: [{ flow: "in-1", label: "income.section40_1" }],
			},
		}
		expect(pathOf(oneEarner)).toEqual(["tax", "returns", 0])
		expect(issuesOf(oneEarner)[0]?.message).toBe(
			"This filing has one return. Move or clear Ploy's claims.",
		)
		const joint = { ...coupleBody(), tax: coupleTax(COUPLE_TAX.returns, "joint") }
		expect(pathOf(joint)).toEqual(["tax", "returns", 1])
		expect(issuesOf(joint)[0]?.message).toBe(
			"This filing has one return. Move or clear Ton's claims.",
		)
	})

	test("an unmarried sole earner's empty holder Return is accepted, and the earner's claims stay", () => {
		const [, partnerClaims] = COUPLE_TAX.returns
		const body = {
			...partnerOnly(false),
			tax: {
				...coupleTax([{ person: "me", claims: {} }, partnerClaims]),
				labels: [{ flow: "in-1", label: "income.section40_1" }],
			},
		}
		expect(setupEditSchema.safeParse(body).success).toBe(true)
	})

	test("a shared claim is refused outside a separate filing, at its claim path", () => {
		const single = withTax({ ...SINGLE_TAX, returns: SHARED })
		expect(pathOf(single)).toEqual(["tax", "returns", 0, "claims", "sharedMortgageInterest"])
		const joint = { ...coupleBody(), tax: coupleTax(SHARED, "joint") }
		expect(pathOf(joint)).toEqual(["tax", "returns", 0, "claims", "sharedMortgageInterest"])
		expect(setupEditSchema.safeParse({ ...coupleBody(), tax: coupleTax(SHARED) }).success).toBe(
			true,
		)
	})

	test("a shared loan is stated on one separate Return only, and a zero is no claim", () => {
		const twice = [SHARED[0], { person: "partner", claims: { sharedMortgageInterest: "40000" } }]
		expect(pathOf({ ...coupleBody(), tax: coupleTax(twice) })).toEqual([
			"tax",
			"returns",
			1,
			"claims",
			"sharedMortgageInterest",
		])
		const zero = [{ person: "me", claims: { sharedMortgageInterest: "0", children: "0" } }]
		expect(setupEditSchema.safeParse(withTax({ ...SINGLE_TAX, returns: zero })).success).toBe(true)
	})

	test("a joint Return is the holder's even when the partner is listed first", () => {
		const body = coupleBody()
		const people = [...body.people].reverse()
		expect(claimantOf({ ...body, people }, "married_joint")).toBe("me")
	})
})
