import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupAnswersOf } from "./answers"
import { spendAnswersOf } from "./spend"
import { setupFixtures } from "./spend-fixtures.test-support"
import { refusalAboveOf, spendProblemOf } from "./spend-refusal"
import { START_WORDS as W } from "./words"

const CATEGORY = coupleBody({
	costs: [{ id: "out-2", label: "Food", amount: "6000", frequency: "monthly", owner: "me" }],
})
const FREE = coupleBody({
	costs: [{ id: "out-2", label: "Gym", amount: "1500", frequency: "monthly", owner: "me" }],
})

describe("a local Spending rule's first issue", () => {
	test("names the cost row its path points at, with plain words for its amount", () => {
		const body = setupAnswersOf(setupFixtures(CATEGORY))
		const issue = { issues: [{ path: ["costs", 0, "amount"], message: "a plain amount" }] }
		expect(spendProblemOf(issue, body)).toEqual({
			row: "out-2",
			message: W.spendAmountNeeded,
			hint: null,
			fromCli: false,
		})
	})

	test("offers a free row's Remove for its amount, and names a blank label", () => {
		const body = setupAnswersOf(setupFixtures(FREE))
		const amount = { issues: [{ path: ["costs", 0, "amount"], message: "a plain amount" }] }
		expect(spendProblemOf(amount, body).message).toBe(W.amountFormatNeeded)
		const label = { issues: [{ path: ["costs", 0, "label"], message: "Too small" }] }
		expect(spendProblemOf(label, body).message).toBe(W.costNameNeeded)
	})

	test("keeps a category's words free of Remove and Name this cost", () => {
		const body = setupAnswersOf(setupFixtures(CATEGORY))
		const amount = { issues: [{ path: ["costs", 0, "amount"], message: "a plain amount" }] }
		const label = { issues: [{ path: ["costs", 0, "label"], message: "Too small" }] }
		expect(spendProblemOf(amount, body).message).toBe(W.spendAmountNeeded)
		expect(spendProblemOf(label, body).message).toBe(W.spendNameFormat)
	})

	test("names no row for a path outside every cost", () => {
		const body = setupAnswersOf(setupFixtures(CATEGORY))
		const issue = { issues: [{ path: ["people", 0, "born"], message: "No." }] }
		expect(spendProblemOf(issue, body).row).toBeNull()
	})
})

describe("a refusal above Next", () => {
	const refusal = { row: "me", message: "No.", hint: null, fromCli: true }

	test("keeps one no cost row draws, and passes one a row does", () => {
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(CATEGORY)))
		expect(refusalAboveOf(refusal, answers)).toEqual(refusal)
		expect(refusalAboveOf({ ...refusal, row: "out-2" }, answers)).toBeNull()
		expect(refusalAboveOf(null, answers)).toBeNull()
	})
})
