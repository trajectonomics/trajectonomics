// Step Tax against the real openretire (design H): a married couple with a child saves You, Work and Tax, the plan stores
// separate Returns with each claim, and the picture's first full year equals `openretire projection run` without a Carry-in.
import { afterAll, describe, expect, test } from "bun:test"
import type { ProjectionRun, TaxYear } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { bareLabelOf } from "../src/lib/edit/tax-labels"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { bodyWithTax, taxDraftsOf, taxModel } from "../src/lib/view/start/tax"
import { taxFigure } from "../src/lib/view/start/tax-figure"
import { firstFullTaxYear } from "../src/lib/view/start/tax-year"
import { bodyWithWork } from "../src/lib/view/start/work-body"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	type Answer,
	AS_OF,
	disposeLedgers,
	openLedger,
	PLAN,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"

/** Step You's save: a couple and their child, with no income, cost, Account, tax, pot or marriage answer. */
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
/** A horizon past every life end and inside the CLI's Gregorian limit. */
const LONG_HORIZON = "2099-12-31"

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

/** The first full year of the CLI's own run, as the page reads it. */
function firstFull(years: readonly TaxYear[]): readonly string[] {
	const full = firstFullTaxYear(years, AS_OF)
	if (full === null) throw new Error("the projection states no full tax year")
	return full.years.map((year) => year.due)
}

describe("a Tax save on a real ledger", () => {
	test(
		"saves a married couple filing separately, and the picture states the CLI's 2027 due",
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
			const body = bodyWithTax(answers, {
				...drafts,
				married: true,
				filing: "separate",
				claims,
			})
			const saved: Answer = await save(editor, setupEditSchema.parse(body))
			if (!saved.ok) throw new Error(saved.error.message)

			const shown = await show()
			expect(shown.main).toBe(true)
			expect(shown.household?.married).toBe(true)
			expect(shown.tax?.filingStatus).toBe("married_separate")
			expect(shown.tax?.returns?.["me"]?.socialSecurity).toBe(10500)
			expect(shown.tax?.returns?.["partner"]?.socialSecurity).toBe(10500)
			expect(shown.tax?.returns?.["me"]?.children).toBe(1)
			expect(shown.tax?.returns?.["partner"]?.children).toBe(1)
			const labels = shown.document.flows.flatMap((flow) =>
				flow.kind === "income" && flow.label !== undefined ? [bareLabelOf(flow.label)] : [],
			)
			expect(labels).toEqual(["income.section40_1", "income.section40_1"])
			expect(planOf(saved).taxed).toBe(true)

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
			const dues = firstFull(run.taxYears)
			expect([...dues].sort()).toEqual(["0.00", "475.00"])

			const figure = taxFigure(saved.snapshot, taxModel(setupAnswersOf(saved.snapshot)))
			expect(figure?.line).toBe("Tax in 2027 · Ploy ฿475 · Ton no tax")
			expect(figure?.rows.map((row) => row.due).sort()).toEqual([...dues].sort())
			console.log(
				`openretire ${argv.join(" ")}: ${dues.join(", ")}; Snapshot scene: ${figure?.rows
					.map((row) => `${row.name} ${row.due}`)
					.join(", ")}`,
			)
		},
		SLOW_MS,
	)
})
