// A stored claim the household or income no longer calls for can be cleared on step Tax (design H §2): parents' health
// insurance after the parent leaves, and social security after the salary is filed as fees. `traj`'s 2027 due says so.
import { afterAll, describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { CHILD } from "../src/lib/edit/setup-fixtures.test-support"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { bodyWithTax, type TaxDrafts, taxDraftsOf, taxModel } from "../src/lib/view/start/tax"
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

/** A parent who turns 68 in the As-of year. */
const PARENT = { ...CHILD, id: "dep-2", name: "Som", relation: "parent" as const, born: "1958-02" }

/** Step You's save: the couple, their child and a parent, with no income, cost, Account, tax, pot or marriage. */
const STEP_YOU = setupEditSchema.parse(
	coupleBody({
		people: [...coupleBody().people, PARENT],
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

/** The CLI's first full year, run as the page runs it, in a fixed order: the lower due first. */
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
	return [...dues].sort()
}

/** A ledger whose couple saved Tax filing separately, each claiming ฿10,500, with the holder's claims added. */
async function taxed(extra: Record<string, string>) {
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
		me: { ...drafts.claims["me"], socialSecurity: "10500", ...extra },
		partner: { ...drafts.claims["partner"], socialSecurity: "10500" },
	}
	const body = bodyWithTax(answers, { ...drafts, married: true, filing: "separate", claims })
	const first = await save(editor, setupEditSchema.parse(body))
	if (!first.ok) throw new Error(first.error.message)
	return { editor, answers: setupAnswersOf(first.snapshot) }
}

/** The drafts with one of the holder's fields emptied. */
function emptied(drafts: TaxDrafts, key: string): TaxDrafts {
	return { ...drafts, claims: { ...drafts.claims, me: { ...drafts.claims["me"], [key]: "" } } }
}

describe("a stored claim nothing calls for any more", () => {
	test(
		"clears a removed parent's health insurance, raising the 2027 due from 0.00 to 475.00",
		async () => {
			const { editor, answers } = await taxed({ parentHealthInsurance: "15000" })
			const removed = await save(
				editor,
				setupEditSchema.parse({
					...answers,
					people: answers.people.filter((one) => one.id !== PARENT.id),
				}),
			)
			if (!removed.ok) throw new Error(removed.error.message)
			const read = setupAnswersOf(removed.snapshot)
			expect(taxModel(read).returns[0]?.parentHealthOnlyStored).toBe(true)
			const claimed = await firstFullDue()
			expect(claimed).toEqual(["0.00", "0.00"])

			const body = bodyWithTax(read, emptied(taxDraftsOf(read), "parentHealthInsurance"))
			const cleared = await save(editor, setupEditSchema.parse(body))
			if (!cleared.ok) throw new Error(cleared.error.message)
			expect((await show()).tax?.returns?.["me"]?.parentHealthInsurance ?? 0).toBe(0)
			const after = await firstFullDue()
			expect(after).toEqual(["0.00", "475.00"])
			console.log(`parents' health claimed: ${claimed.join(", ")}; cleared: ${after.join(", ")}`)
		},
		SLOW_MS,
	)

	test(
		"keeps social security cleared when the salary is then filed as fees, for a 2027 due of 1000.00",
		async () => {
			const { editor, answers } = await taxed({})
			const claimed = await firstFullDue()
			expect(claimed).toEqual(["0.00", "475.00"])
			const drafts = emptied(taxDraftsOf(answers), "socialSecurity")
			const fees = { ...drafts, kinds: { ...drafts.kinds, "in-1": "income.section40_2" } }
			const saved = await save(editor, setupEditSchema.parse(bodyWithTax(answers, fees)))
			if (!saved.ok) throw new Error(saved.error.message)
			expect((await show()).tax?.returns?.["me"]?.socialSecurity ?? 0).toBe(0)
			const after = await firstFullDue()
			expect(after).toEqual(["0.00", "1000.00"])
			console.log(`social security claimed: ${claimed.join(", ")}; cleared: ${after.join(", ")}`)
		},
		SLOW_MS,
	)
})
