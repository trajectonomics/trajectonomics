// The Milestone form's saves against the real openretire (web ADR 0035): each kind of condition goes through the page's plan
// write and, for an age, the household write after it, and reads back into the form's own text.

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { SLOW_MS } from "./edit-fixture.test-support"
import { settle } from "./editor-running.test-support"
import { one, prepare, stored, writeHousehold, writePlan } from "./milestone-form.test-support"
import {
	disposeMilestones,
	PLAN,
	planOf,
	post,
	setupMilestones,
} from "./milestone-ledger.test-support"

beforeAll(async () => {
	await setupMilestones()
}, SLOW_MS)
afterEach(settle, SLOW_MS)
afterAll(disposeMilestones)

/** A test against the real CLI: a fresh ledger takes a while per Edit. */
const slow = (name: string, run: () => Promise<void>) => test(name, run, SLOW_MS)

describe("a condition of each kind is saved, and reads back as its own text", () => {
	slow("a date writes one plan, and reads back with its name, date and combine all", async () => {
		const made = prepare(one("date", { date: "2030-01-02" }, "Saved date"))
		expect(made.saves.household).toBeNull()
		expect((await writePlan(made)).ok).toBe(true)
		const { entry, draft: back } = stored(made.built.milestone.id)
		expect(entry).toBeDefined()
		expect(back.name).toBe("Saved date")
		expect(back.combine).toBe("all")
		expect(back.criteria[0]).toMatchObject({ kind: "date", date: "2030-01-02" })
	})

	slow(
		"an age writes the plan, then the household, and reads back as the person and age",
		async () => {
			const made = prepare(one("age", { person: "me", age: "55" }, "Saved age"))
			expect(made.saves.document).not.toBeNull()
			expect(made.saves.household).not.toBeNull()
			const planWrite = await writePlan(made)
			expect(planWrite.ok).toBe(true)
			expect((await writeHousehold(planWrite, made)).ok).toBe(true)
			const { plan, draft: back } = stored(made.built.milestone.id)
			expect(back.criteria[0]).toMatchObject({ kind: "age", person: "me", age: "55" })
			expect(plan.household?.anchors).toContainEqual({
				path: `milestones.${made.built.milestone.id}.criteria.age.on`,
				person: "me",
				age: 55,
			})
		},
	)

	slow("moving only an age sends the household write alone", async () => {
		const first = prepare(one("age", { person: "me", age: "60" }, "Moved age"))
		const planWrite = await writePlan(first)
		expect(planWrite.ok).toBe(true)
		expect((await writeHousehold(planWrite, first)).ok).toBe(true)
		const { plan, entry, draft } = stored(first.built.milestone.id)
		const moved = { ...draft, criteria: [{ ...draft.criteria[0]!, age: "61" }] }
		const made = prepare(moved, entry)
		expect(made.saves.document).toBeNull()
		expect(made.saves.household).not.toBeNull()
		const answer = await post({
			kind: "set-household",
			name: PLAN,
			householdHash: plan.householdHash,
			household: made.saves.household,
		})
		expect(answer.ok).toBe(true)
		expect(stored(first.built.milestone.id).draft.criteria[0]).toMatchObject({ age: "61" })
	})

	slow("months before another Milestone count backwards and read back as before", async () => {
		const made = prepare(
			one("after", { milestone: "retire", direction: "before", months: "6" }, "Saved after"),
		)
		expect((await writePlan(made)).ok).toBe(true)
		expect(stored(made.built.milestone.id).draft.criteria[0]).toMatchObject({
			kind: "after",
			milestone: "retire",
			direction: "before",
			months: "6",
		})
	})

	slow(
		"a figure reaching an amount reads back as the figure, comparison, amount and terms",
		async () => {
			const made = prepare(
				one(
					"amount",
					{ figure: "netWorth", comparison: "atMost", amount: "2000000.00", terms: "real" },
					"Saved amount",
				),
			)
			expect((await writePlan(made)).ok).toBe(true)
			expect(stored(made.built.milestone.id).draft.criteria[0]).toMatchObject({
				kind: "amount",
				figure: "netWorth",
				comparison: "atMost",
				amount: "2000000.00",
				terms: "real",
			})
		},
	)

	slow(
		"a multiple writes num and den by string operations and reads back as the typed times",
		async () => {
			const bank = planOf().doc.accounts[0]?.id ?? ""
			const made = prepare(
				one(
					"multiple",
					{
						figure: "accounts",
						accounts: [bank],
						comparison: "atLeast",
						base: "next12Months",
						times: "27.5",
						terms: "nominal",
					},
					"Saved multiple",
				),
			)
			expect((await writePlan(made)).ok).toBe(true)
			expect(stored(made.built.milestone.id).draft.criteria[0]).toMatchObject({
				kind: "multiple",
				figure: "accounts",
				accounts: [bank],
				comparison: "atLeast",
				base: "next12Months",
				times: "27.5",
				terms: "nominal",
			})
		},
	)
})
