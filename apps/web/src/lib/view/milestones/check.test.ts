import { describe, expect, test } from "bun:test"
import { problemsOf } from "./check"
import { emptyCriterion, emptyDraft, type MilestoneDraft } from "./draft"
import { CONTEXT } from "./plans.test-support"

/** A draft with one condition of a kind, and a name. */
function one(fields: Partial<MilestoneDraft["criteria"][number]>, name = "Ready"): MilestoneDraft {
	return { ...emptyDraft(), name, criteria: [{ ...emptyCriterion(), ...fields }] }
}

/** The problems of a draft, as the form keys them. */
function problems(draft: MilestoneDraft): Record<string, string> {
	return Object.fromEntries(problemsOf(draft, CONTEXT))
}

describe("the problems a Milestone draft has at its fields", () => {
	test("a new Milestone fills nothing in, so its name and its one condition are problems", () => {
		expect(problems(emptyDraft())).toEqual({
			name: "Enter a name for the Milestone.",
			"criteria.0.kind": "Choose what the condition waits for.",
		})
		const unnamed = { ...one({ kind: "date", date: "2030-01-01" }), name: "  " }
		expect(problems(unnamed)).toEqual({ name: "Enter a name for the Milestone." })
	})

	test("an unchosen kind is the only problem of its condition", () => {
		expect(problems(one({}))).toEqual({ "criteria.0.kind": "Choose what the condition waits for." })
	})

	test("a kind's fields are each a problem until chosen, in the order they read", () => {
		expect(problems(one({ kind: "date" }))).toEqual({
			"criteria.0.date": "Enter the date as YYYY-MM-DD.",
		})
		expect(problems(one({ kind: "age" }))).toEqual({
			"criteria.0.person": "Choose whose age it is.",
			"criteria.0.age": "Enter the age in whole years.",
		})
		expect(problems(one({ kind: "after" }))).toEqual({
			"criteria.0.milestone": "Choose the Milestone to count from.",
			"criteria.0.direction": "Choose after or before it.",
			"criteria.0.months": "Enter whole months.",
		})
		expect(problems(one({ kind: "amount" }))).toEqual({
			"criteria.0.figure": "Choose the figure.",
			"criteria.0.comparison": "Choose at least or at most.",
			"criteria.0.terms": "Choose the money.",
			"criteria.0.amount": "Enter the amount as a decimal number, such as 50000.00.",
		})
	})

	test("a multiple also asks for its other figure, its Accounts and its times", () => {
		expect(problems(one({ kind: "multiple" }))).toEqual({
			"criteria.0.figure": "Choose the figure.",
			"criteria.0.comparison": "Choose at least or at most.",
			"criteria.0.terms": "Choose the money.",
			"criteria.0.times": "Enter the times as a number with at most two places, such as 1.5.",
			"criteria.0.base": "Choose the other figure.",
		})
	})

	test("a figure over Accounts asks for at least one, at the Accounts field", () => {
		const amount = one({
			kind: "amount",
			figure: "accounts",
			comparison: "atLeast",
			amount: "1.00",
			terms: "real",
		})
		expect(problems(amount)).toEqual({ "criteria.0.accounts": "Choose at least one Account." })
		const multiple = one({
			kind: "multiple",
			figure: "netWorth",
			comparison: "atLeast",
			base: "accounts",
			times: "2",
			terms: "real",
		})
		expect(problems(multiple)).toEqual({
			"criteria.0.baseAccounts": "Choose at least one Account for the other figure.",
		})
	})

	test("a second condition needs the combine word, and an age needs a person of this household", () => {
		const two = {
			...one({ kind: "date", date: "2030-01-01" }),
			criteria: [
				{ ...emptyCriterion(), kind: "date", date: "2030-01-01" },
				{ ...emptyCriterion(), kind: "age", person: "nobody", age: "60" },
			],
		}
		expect(problems(two)).toEqual({
			combine: "Choose whether all of these hold or any one.",
			"criteria.1.person": "Choose whose age it is.",
		})
	})

	test("a name the CLI would refuse is the label problem, and a filled draft has none", () => {
		const label = { ...one({ kind: "date", date: "2030-01-01" }, "a".repeat(81)), combine: "all" }
		expect(problems(label)).toEqual({
			name: "Enter a name of at most 80 characters, or leave it empty.",
		})
		const filled = { ...one({ kind: "date", date: "2030-01-01" }), combine: "all" }
		expect(problems(filled)).toEqual({})
	})
})
