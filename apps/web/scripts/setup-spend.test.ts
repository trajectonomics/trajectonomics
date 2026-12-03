// Step Spending against the real openretire (design): a couple and their child save You and Work, then Spending saves the
// category costs, a yearly row and the child's cost, and `scenario show` holds every Flow, Owner and the child's end.
import { afterAll, describe, expect, test } from "bun:test"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { spendAnswersOf } from "../src/lib/view/start/spend"
import { bodyWithCosts } from "../src/lib/view/start/spend-body"
import { bodyWithWork } from "../src/lib/view/start/work-body"
import { nextCostId } from "../src/lib/view/start/work-ids"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	type Answer,
	disposeLedgers,
	hashesOf,
	openLedger,
	planOf,
	save,
	show,
} from "./setup-ledger.test-support"

/** Step You's save: a couple and their child, with no income, cost, Account, tax or pot. */
const STEP_YOU = setupEditSchema.parse(
	coupleBody({ incomes: [], costs: [], accountOwners: [], pot: [], tax: null }),
)

/** Step Work's save: one salary each. */
const INCOMES: SetupEdit["incomes"] = [
	{ id: "in-1", label: "Salary", amount: "30000", frequency: "monthly", earned: true, owner: "me" },
	{
		id: "in-2",
		label: "Earnings",
		amount: "40000",
		frequency: "monthly",
		earned: true,
		owner: "partner",
	},
]

/** You, then Work, then the Spending body a couple's answers state. */
/** The Spending save the helper made, once its own checks passed. */
type Saved = Extract<Answer, { ok: true }>

async function spendingPlan(editor: Awaited<ReturnType<typeof openLedger>>): Promise<Saved> {
	const you = await save(editor, STEP_YOU)
	if (!you.ok) throw new Error(you.error.message)
	const work = setupAnswersOf(you.snapshot)
	const worked = await save(
		editor,
		setupEditSchema.parse(bodyWithWork(work, { people: work.people, incomes: INCOMES, pot: null })),
	)
	if (!worked.ok) throw new Error(worked.error.message)
	const stored = setupAnswersOf(worked.snapshot)
	const answers = spendAnswersOf(setupAnswersOf(worked.snapshot))
	const pool = [...stored.incomes.map((row) => row.id), ...stored.costs.map((row) => row.id)]
	const next = () => {
		const id = nextCostId(pool)
		pool.push(id)
		return id
	}
	const body = bodyWithCosts(stored, {
		categories: answers.categories.map((row) => {
			if (row.name === "Home & rent")
				return { ...row, id: next(), amount: "15000", owner: "me" as const }
			if (row.name === "Food")
				return { ...row, id: next(), amount: "8000", owner: "shared" as const }
			if (row.name === "Getting around")
				return { ...row, id: next(), amount: "3000", owner: "partner" as const }
			return row
		}),
		free: [
			{
				id: next(),
				label: "Insurance",
				amount: "12000",
				frequency: "annual",
				owner: "shared",
				until: null,
				order: -1,
			},
		],
		dependents: answers.dependents.map((row) => ({ ...row, amount: "5000" })),
	})
	const first = await save(editor, setupEditSchema.parse(body))
	if (!first.ok) throw new Error(first.error.message)
	return first
}

afterAll(disposeLedgers)

describe("a Spending save on a real ledger", () => {
	test(
		"saves each cost Flow, every Owner, and the child's cost ending at 22",
		async () => {
			const editor = await openLedger()
			const first = await spendingPlan(editor)
			const shown = await show()
			expect(shown.document.flows.map((flow) => flow.id)).toEqual([
				"in-1",
				"in-2",
				"out-3",
				"out-4",
				"out-5",
				"out-6",
				"out-7",
			])
			expect(shown.document.flows.map((flow) => flow.displayLabel).slice(2)).toEqual([
				"Home & rent",
				"Food",
				"Getting around",
				"Insurance",
				"Costs for Mai",
			])
			expect(shown.document.flows.map((flow) => flow.frequency).slice(2)).toEqual([
				"monthly",
				"monthly",
				"monthly",
				"annual",
				"monthly",
			])
			const owners = new Map((shown.household?.owners ?? []).map((one) => [one.path, one.person]))
			expect(owners.get("flows.out-3")).toBe("me")
			expect(owners.get("flows.out-4")).toBe("shared")
			expect(owners.get("flows.out-5")).toBe("partner")
			expect(owners.get("flows.out-6")).toBe("shared")
			expect(owners.get("flows.out-7")).toBe("shared")
			// The child was born 2021-06, so age 22 is the last day of June 2043.
			expect(shown.document.flows.find((flow) => flow.id === "out-7")?.end).toBe("2043-06-30")
			expect(
				planOf(first).document.flows.some(
					(flow) => flow.id === "out-7" && flow.end === "2043-06-30",
				),
			).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"an unchanged re-save keeps the content and household hashes",
		async () => {
			const editor = await openLedger()
			const first = await spendingPlan(editor)
			const plan = planOf(first)
			const again = setupAnswersOf(first.snapshot)
			const rework = bodyWithCosts(again, spendAnswersOf(setupAnswersOf(first.snapshot)))
			const second = await save(editor, setupEditSchema.parse(rework))
			if (!second.ok) throw new Error(second.error.message)
			expect(hashesOf(planOf(second))).toEqual(hashesOf(plan))
		},
		SLOW_MS,
	)
})
