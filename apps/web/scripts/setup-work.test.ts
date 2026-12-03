// Step Work against the real openretire (design): a couple's step You saves, then their Work answers save as the plan's
// income Flows, Owners, jobs and pot, and a taxed couple's new salary row is accepted by the CLI.
import { afterAll, describe, expect, test } from "bun:test"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { setupEditSchema } from "../src/lib/edit/setup-edit"
import { taxedCoupleBody } from "../src/lib/edit/setup-tax-fixtures.test-support"
import { bareLabelOf } from "../src/lib/edit/tax-labels"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { bodyWithWork } from "../src/lib/view/start/work-body"
import { withJob } from "../src/lib/view/start/work-rows"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	disposeLedgers,
	hashesOf,
	openLedger,
	planOf,
	save,
	show,
} from "./setup-ledger.test-support"

/** The step You save: a couple, with no income, cost, Account, tax or pot yet. */
const STEP_YOU = setupEditSchema.parse({
	...coupleBody({
		incomes: [],
		costs: [],
		accountOwners: [],
		pot: [],
		tax: null,
	}),
})

/** The Work answers: a salary each, a shared bonus, and the pot each pays into. */
const ROWS = [
	{
		id: "in-1" as const,
		label: "Salary",
		amount: "30000",
		frequency: "monthly" as const,
		earned: true,
		owner: "me" as const,
	},
	{
		id: "in-2" as const,
		label: "Earnings",
		amount: "40000",
		frequency: "monthly" as const,
		earned: true,
		owner: "partner" as const,
	},
	{
		id: "in-3" as const,
		label: "Bonus",
		amount: "50000",
		frequency: "annual" as const,
		earned: true,
		owner: "shared" as const,
	},
]

const POT = [
	{ person: "me", amount: "15000" },
	{ person: "partner", amount: "14000" },
]

/** The Work body a saved step You reads back, with both jobs and the rows above. */
function workBody(editorAnswers: ReturnType<typeof setupAnswersOf>) {
	const people = withJob(withJob(editorAnswers.people, "me", "teacher"), "partner", "tech")
	return bodyWithWork(editorAnswers, { people, incomes: ROWS, pot: POT })
}

afterAll(disposeLedgers)

describe("a Work save on a real ledger", () => {
	test(
		"saves each income Flow, every Owner, both jobs and the pot",
		async () => {
			const editor = await openLedger()
			const you = await save(editor, STEP_YOU)
			if (!you.ok) throw new Error(you.error.message)
			const saved = await save(
				editor,
				setupEditSchema.parse(workBody(setupAnswersOf(you.snapshot))),
			)
			if (!saved.ok) throw new Error(saved.error.message)
			const shown = await show()
			expect(shown.document.flows.map((flow) => flow.id)).toEqual(["in-1", "in-2", "in-3"])
			expect(shown.document.flows.map((flow) => flow.displayLabel)).toEqual([
				"Salary",
				"Earnings",
				"Bonus",
			])
			expect(shown.document.flows.map((flow) => flow.frequency)).toEqual([
				"monthly",
				"monthly",
				"annual",
			])
			expect(shown.household?.owners).toEqual([
				{ path: "flows.in-1", person: "me" },
				{ path: "flows.in-2", person: "partner" },
				{ path: "flows.in-3", person: "shared" },
			])
			const work = new Map((shown.household?.people ?? []).map((one) => [one.id, one.work]))
			expect(work.get("me")).toBe("teacher")
			expect(work.get("partner")).toBe("tech")
			expect(shown.household?.pot).toEqual([
				{ person: "me", amount: "15000", frequency: "monthly" },
				{ person: "partner", amount: "14000", frequency: "monthly" },
			])
		},
		SLOW_MS,
	)

	test(
		"an unchanged re-save keeps the content and household hashes",
		async () => {
			const editor = await openLedger()
			const you = await save(editor, STEP_YOU)
			if (!you.ok) throw new Error(you.error.message)
			const first = await save(
				editor,
				setupEditSchema.parse(workBody(setupAnswersOf(you.snapshot))),
			)
			if (!first.ok) throw new Error(first.error.message)
			const plan = planOf(first)
			const again = setupAnswersOf(first.snapshot)
			const rework = bodyWithWork(again, {
				people: again.people,
				incomes: again.incomes,
				pot: again.pot ?? null,
			})
			const second = await save(editor, setupEditSchema.parse(rework))
			if (!second.ok) throw new Error(second.error.message)
			expect(hashesOf(planOf(second))).toEqual(hashesOf(plan))
		},
		SLOW_MS,
	)

	test(
		"a taxed couple's new salary row is accepted and gets its flow's label",
		async () => {
			const editor = await openLedger()
			const taxed = await save(editor, taxedCoupleBody({ accountOwners: [] }))
			if (!taxed.ok) throw new Error(taxed.error.message)
			const stored = setupAnswersOf(taxed.snapshot)
			const rows = [
				...stored.incomes,
				{
					id: "in-9" as const,
					label: "Salary",
					amount: "20000",
					frequency: "monthly" as const,
					earned: true,
					owner: "partner" as const,
				},
			]
			const next = bodyWithWork(stored, {
				people: stored.people,
				incomes: rows,
				pot: stored.pot ?? null,
			})
			expect(next.tax?.labels).toContainEqual({
				flow: "in-9",
				label: "income.section40_1",
			})
			const saved = await save(editor, setupEditSchema.parse(next))
			if (!saved.ok) throw new Error(saved.error.message)
			const shown = await show()
			const added = shown.document.flows.find((flow) => flow.id === "in-9")
			expect(bareLabelOf(added?.label ?? "")).toBe("income.section40_1")
		},
		SLOW_MS,
	)
})
