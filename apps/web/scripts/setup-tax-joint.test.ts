// A joint Tax save on a real ledger (design H §2): a government holder and an office partner file together, so the
// partner's 40(1) work shows social security once for the return; claiming ฿10,500 lowers the CLI's 2027 due.
import { afterAll, describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { CHILD, HOLDER } from "../src/lib/edit/setup-fixtures.test-support"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { bodyWithTax, taxDraftsOf, taxModel } from "../src/lib/view/start/tax"
import { taxFigure } from "../src/lib/view/start/tax-figure"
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
/** The partner's answers with an office job, so their 40(1) salary qualifies. */
const PARTNER = coupleBody().people.find((person) => person.id === "partner")!
/** The couple's answers at step You: a government holder, an office partner and their child. */
const STEP_YOU = setupEditSchema.parse(
	coupleBody({
		people: [{ ...HOLDER, work: "government" }, CHILD, { ...PARTNER, work: "office" }],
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

describe("a joint Tax save on a real ledger", () => {
	test(
		"shows social security for the office partner and lowers the 2027 due from 12100.00 to 11050.00",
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
			const joint = { ...taxDraftsOf(answers), married: true, filing: "joint" as const }
			expect(taxModel(answers, joint).returns[0]?.showSocialSecurity).toBe(true)

			const firstTax = bodyWithTax(answers, joint)
			const first = await save(editor, setupEditSchema.parse(firstTax))
			if (!first.ok) throw new Error(first.error.message)
			expect((await show()).tax?.filingStatus).toBe("married_joint")
			expect(await firstFullDue()).toEqual(["12100.00"])

			const read = setupAnswersOf(first.snapshot)
			const drafts = taxDraftsOf(read)
			const claims = {
				...drafts.claims,
				me: { ...drafts.claims["me"], socialSecurity: "10500" },
			}
			const second = await save(
				editor,
				setupEditSchema.parse(bodyWithTax(read, { ...drafts, claims })),
			)
			if (!second.ok) throw new Error(second.error.message)
			const due = await firstFullDue()
			expect(due).toEqual(["11050.00"])

			const figure = taxFigure(second.snapshot, taxModel(setupAnswersOf(second.snapshot)))
			expect(figure?.rows.map((row) => row.due)).toEqual([...due])
			expect(figure?.line).toBe("Tax in 2027 · You two ฿11,050")
			console.log(`the page's figure: ${figure?.line}`)
		},
		SLOW_MS,
	)
})
