// A removed child's claim can be cleared on step Tax (design H §2): a taxed couple loses the child on step You, the
// Tax step still shows the stored claim so it can be set to 0, and `traj`'s 2027 due rises to the no-child figures.
import { afterAll, describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { bodyWithTax, taxDraftsOf, taxModel } from "../src/lib/view/start/tax"
import { firstFullTaxYear } from "../src/lib/view/start/tax-year"
import { bodyWithWork } from "../src/lib/view/start/work-body"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	AS_OF,
	disposeLedgers,
	openLedger,
	PLAN,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"

/** A horizon past every life end and inside the CLI's Gregorian limit. */
const LONG_HORIZON = "2099-12-31"

/** Step You's save: the couple and their child, with no income, cost, Account, tax, pot or marriage answer. */
const STEP_YOU = setupEditSchema.parse(
	coupleBody({
		incomes: [],
		costs: [],
		accountOwners: [],
		pot: [],
		tax: null,
		married: undefined,
	}),
)

/** Step Work's save: the two salaries, ฿30,000 and ฿28,000 a month. */
const INCOMES: SetupEdit["incomes"] = [
	{ id: "in-1", label: "Salary", amount: "30000", frequency: "monthly", earned: true, owner: "me" },
	{
		id: "in-4",
		label: "Earnings",
		amount: "28000",
		frequency: "monthly",
		earned: true,
		owner: "partner",
	},
]

afterAll(disposeLedgers)

/** The CLI's first full year, run as the page runs it: no `--carry-in`. */
async function firstFullDue(): Promise<readonly string[]> {
	const argv = [
		"projection",
		"run",
		`--scenario=${PLAN}`,
		"--as-of",
		AS_OF,
		"--horizon",
		LONG_HORIZON,
		"--json",
	]
	const run = JSON.parse(await traj(argv)) as ProjectionRun
	const full = firstFullTaxYear(run.taxYears, AS_OF)
	const dues = full?.years.map((year) => year.due) ?? []
	console.log(`openretire ${argv.join(" ")}: ${dues.join(", ")}`)
	return dues
}

/** Every Return's child count as `scenario show` states it: 0 is no claim. */
async function childrenNow(): Promise<readonly number[]> {
	const returns = (await show()).tax?.returns ?? {}
	return Object.keys(returns)
		.sort()
		.map((person) => returns[person]?.children ?? 0)
}

describe("a child removed after the tax save", () => {
	test(
		"keeps the stored claim clearable, and clearing it raises the 2027 due to the no-child figures",
		async () => {
			const editor = await openLedger(LONG_HORIZON)
			const you = await save(editor, STEP_YOU)
			if (!you.ok) throw new Error(you.error.message)
			const youAnswers = setupAnswersOf(you.snapshot)
			const worked = await save(
				editor,
				setupEditSchema.parse(
					bodyWithWork(youAnswers, { people: youAnswers.people, incomes: INCOMES, pot: null }),
				),
			)
			if (!worked.ok) throw new Error(worked.error.message)

			const answers = setupAnswersOf(worked.snapshot)
			const drafts = taxDraftsOf(answers)
			const claims = {
				...drafts.claims,
				me: { ...drafts.claims["me"], socialSecurity: "10500" },
				partner: { ...drafts.claims["partner"], socialSecurity: "10500" },
			}
			const taxed = { ...drafts, married: true, filing: "separate" as const, claims }
			const first = await save(editor, setupEditSchema.parse(bodyWithTax(answers, taxed)))
			if (!first.ok) throw new Error(first.error.message)
			expect(await childrenNow()).toEqual([1, 1])
			const withChild = await firstFullDue()
			expect([...withChild].sort()).toEqual(["0.00", "475.00"])

			const kept = setupAnswersOf(first.snapshot)
			const withoutChild = setupEditSchema.parse({
				...kept,
				people: kept.people.filter((one) => one.id !== "dep-1"),
			})
			const removed = await save(editor, withoutChild)
			if (!removed.ok) throw new Error(removed.error.message)

			const read = setupAnswersOf(removed.snapshot)
			const model = taxModel(read)
			expect(model.returns[0]?.childrenMax).toBe(0)
			expect(model.returns[0]?.childrenOnlyStored).toBe(true)
			expect(model.returns[0]?.claims["children"]).toBe("1")

			const later = taxDraftsOf(read)
			const zeroed = {
				...later,
				claims: {
					me: { ...later.claims["me"], children: "0", childrenAtHigherRate: "0" },
					partner: { ...later.claims["partner"], children: "0", childrenAtHigherRate: "0" },
				},
			}
			const cleared = await save(editor, setupEditSchema.parse(bodyWithTax(read, zeroed)))
			if (!cleared.ok) throw new Error(cleared.error.message)
			expect(await childrenNow()).toEqual([0, 0])
			const noChild = await firstFullDue()
			expect([...noChild].sort()).toEqual(["1975.00", "775.00"])
			expect(noChild).not.toEqual(withChild)
			console.log(`with child: ${withChild.join(", ")}; without: ${noChild.join(", ")}`)
		},
		SLOW_MS,
	)
})
