import { describe, expect, test } from "bun:test"
import { setupEditSchema } from "./setup-edit"
import { setupBody } from "./setup-fixtures.test-support"
import { SINGLE_TAX, taxedBody } from "./setup-tax-fixtures.test-support"

/** The path the first refusal names. */
function pathOf(body: Record<string, unknown>): PropertyKey[] | undefined {
	return setupEditSchema.safeParse(body).error?.issues[0]?.path
}

/** The single person's body with its tax section changed. */
function withTax(tax: Record<string, unknown>): Record<string, unknown> {
	return { ...setupBody(), tax }
}

describe("the save-setup tax section", () => {
	test("takes a labelled, claimed section, and refuses an unknown field", () => {
		expect(setupEditSchema.safeParse(taxedBody()).success).toBe(true)
		expect(pathOf(withTax({ ...SINGLE_TAX, surprise: true }))).toEqual(["tax"])
	})

	test("labels every income Flow, and refuses a missing one at tax.labels", () => {
		const [first] = SINGLE_TAX.labels
		expect(pathOf(withTax({ ...SINGLE_TAX, labels: [first] }))).toEqual(["tax", "labels"])
	})

	test("a label names an income Flow of the body, and is one traj reads", () => {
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

	test("a return names an adult", () => {
		const returns = [...SINGLE_TAX.returns, { person: "dep-1", claims: {} }]
		expect(pathOf(withTax({ ...SINGLE_TAX, returns }))).toEqual(["tax", "returns", 1, "person"])
	})

	test("a claim is a count or an amount traj reads, and the filing is separate or joint", () => {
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
})
