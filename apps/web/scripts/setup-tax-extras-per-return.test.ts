// Step Tax draws each Return's own insurance disclosure (design H §2): a partner's parents' health insurance, stored
// outside the step because only the holder's disclosure was drawn, is cleared through the step's save once the parent
// leaves. `traj`'s 2027 due says so: 29750.00 with the claim, 32000.00 without it.
import { afterAll, describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupBody, type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { CHILD } from "../src/lib/edit/setup-fixtures.test-support"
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

/** A horizon that holds the first full tax year after the As-of, 2027. */
const HORIZON = "2028-12-31"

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

/** Step Work's save: the holder's ฿30,000 and the partner's ฿60,000 a month. */
const INCOMES: SetupEdit["incomes"] = [
	{ id: "in-1", label: "Salary", amount: "30000", frequency: "monthly", earned: true, owner: "me" },
	{
		id: "in-4",
		label: "Earnings",
		amount: "60000",
		frequency: "monthly",
		earned: true,
		owner: "partner",
	},
]

type Editor = Awaited<ReturnType<typeof openLedger>>

afterAll(disposeLedgers)

/** The partner's 2027 due, from the CLI's own run as the page reads it. */
async function partnerDue(): Promise<string> {
	const argv = [
		"projection",
		"run",
		`--scenario=${PLAN}`,
		"--as-of",
		AS_OF,
		"--horizon",
		HORIZON,
		"--json",
	]
	const run = JSON.parse(await traj(argv)) as ProjectionRun
	const full = firstFullTaxYear(run.taxYears, AS_OF)
	const due = full?.years.find((year) => year.filer === "partner")?.due ?? ""
	console.log(`openretire ${argv.join(" ")}: partner due ${due}`)
	return due
}

/** Step You, then step Work, as the page saves them. */
async function workedAnswers(editor: Editor): Promise<SetupBody> {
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
	return setupAnswersOf(worked.snapshot)
}

/** Step Tax's save: filing separately, the holder claiming social security. */
async function taxedPlan(editor: Editor, answers: SetupBody): Promise<void> {
	const drafts = taxDraftsOf(answers)
	const claims = {
		me: { ...drafts.claims["me"], socialSecurity: "10500" },
		partner: { ...drafts.claims["partner"] },
	}
	const saved = await save(
		editor,
		setupEditSchema.parse(
			bodyWithTax(answers, { ...drafts, married: true, filing: "separate", claims }),
		),
	)
	if (!saved.ok) throw new Error(saved.error.message)
}

/** The Tax profile's own merge stores the partner's parents' health insurance, outside step Tax. */
async function storePartnerClaim(editor: Editor): Promise<SetupBody> {
	await traj([
		"scenario",
		"tax",
		PLAN,
		"--merge",
		"--parent-health-insurance",
		"partner=15000",
		"--if-hash",
		(await show()).contentHash,
		"--json",
	])
	const refreshed = await editor.refresh()
	if (!refreshed.ok) throw new Error(refreshed.error.message)
	return setupAnswersOf(refreshed.snapshot)
}

/** Step You's save with the parent removed. */
async function removedParent(editor: Editor, answers: SetupBody): Promise<SetupBody> {
	const removed = await save(
		editor,
		setupEditSchema.parse({
			...answers,
			people: answers.people.filter((one) => one.id !== PARENT.id),
		}),
	)
	if (!removed.ok) throw new Error(removed.error.message)
	return setupAnswersOf(removed.snapshot)
}

/** The step's save with the partner's field cleared, as the card's own input clears it. */
async function clearPartnerClaim(editor: Editor, answers: SetupBody): Promise<void> {
	const drafts = taxDraftsOf(answers)
	const cleared = await save(
		editor,
		setupEditSchema.parse(
			bodyWithTax(answers, {
				...drafts,
				claims: {
					...drafts.claims,
					partner: { ...drafts.claims["partner"], parentHealthInsurance: "" },
				},
			}),
		),
	)
	if (!cleared.ok) throw new Error(cleared.error.message)
}

describe("each Return's stored disclosure", () => {
	test(
		"clears the partner's parents' health insurance, raising the 2027 due from 29750.00 to 32000.00",
		async () => {
			const editor = await openLedger(HORIZON)
			const worked = await workedAnswers(editor)
			await taxedPlan(editor, worked)
			const claimedAnswers = await storePartnerClaim(editor)
			expect((await show()).tax?.returns?.["partner"]?.parentHealthInsurance).toBe(15000)
			expect(await partnerDue()).toBe("29750.00")

			// Step You removes the parent; the stored claim stays on the partner's Return.
			const read = await removedParent(editor, claimedAnswers)
			const partner = taxModel(read).returns.find((ret) => ret.person === "partner")
			expect(partner?.showExtras).toBe(true)
			expect(partner?.extrasOnlyStored).toBe(true)
			expect(partner?.claims["parentHealthInsurance"]).toBe("15000")

			await clearPartnerClaim(editor, read)
			expect((await show()).tax?.returns?.["partner"]?.parentHealthInsurance ?? 0).toBe(0)
			expect(await partnerDue()).toBe("32000.00")
		},
		SLOW_MS,
	)
})
