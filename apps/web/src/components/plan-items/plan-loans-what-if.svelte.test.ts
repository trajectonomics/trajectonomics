import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { useSessionHooks } from "../../client/what-if.test-support"
import { type ScenarioDocument, scenarioFlow } from "../../lib/contract"
import { baselineRead } from "../../lib/view/plan-items/fixtures.test-support"
import { loanOf } from "../../lib/view/plan-items/loan-document"
import { loanDraftOf, loanFromDraft } from "../../lib/view/plan-items/loan-draft"
import { loanPlanDocument } from "../../lib/view/plan-items/loan-fixtures.test-support"
import { recordOf } from "../../lib/what-if/session"
import { tryLoanInWhatIf } from "./loan-what-if"
import PlanItemsList from "./PlanItemsList.svelte"
import { assets, HASH, runWithLoan } from "./plan-loans.test-support"

useSessionHooks()

/** The Plan's compact Assets and debts tab, which opens each full card in the drawer. */
function compactAssets(doc: ScenarioDocument = loanPlanDocument()): string {
	return render(PlanItemsList, {
		props: {
			kind: "assets",
			name: "base",
			doc,
			household: null,
			baseline: baselineRead(),
			run: runWithLoan(),
			editable: true,
			contentHash: HASH,
			density: "compact",
		},
	}).body
}

/** The loan plan with a withdrawal no loan card places: a read-only loan Flow the Plan draws. */
function planWithOther(): ScenarioDocument {
	const doc = loanPlanDocument()
	return {
		...doc,
		flows: [
			...doc.flows,
			scenarioFlow.parse({
				id: "bike-draw",
				kind: "withdrawal",
				frequency: "once",
				start: "2027-06-01",
				amount: "20000.00",
				growth: { bps: 0 },
				source: "bank",
			}),
		],
	}
}

describe("a loan card in a What-if session", () => {
	test("a tried principal shows the what-if's amount with the plan's struck through, as an Account card does", () => {
		const doc = loanPlanDocument()
		const stored = loanOf(doc, "loan")
		if (stored === undefined) throw new Error("no loan")
		const edited = loanFromDraft(
			{ ...loanDraftOf(stored), principal: "400000.00" },
			{ doc, existing: stored },
		)
		if (!edited.ok) throw new Error(JSON.stringify(edited.problems))
		expect(tryLoanInWhatIf("base", HASH, stored, edited.loan)).toEqual([])
		const body = assets()
		expect(body).toContain("400,000.00")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*500,000\.00/s)
		expect(body).toContain("The schedule and what the loan owes are the plan's own")
		expect(whatIfSession.changes.map((change) => change.label)).toEqual([
			"Loan loan tried as edited",
		])
	})

	test("a loan switched off is dimmed, says so, and offers one switch", () => {
		const doc = loanPlanDocument()
		const stored = loanOf(doc, "loan")
		if (stored === undefined) throw new Error("no loan")
		const spec = {
			kind: "loan",
			name: "loan",
			paths: ["accounts.loan", "flows.car-loan", "flows.car-draw"],
		} as const
		whatIfSession.setGroupOff("base", HASH, spec, spec.paths, true)
		const body = assets()
		expect(body).toContain("opacity-60")
		expect(body).toContain("Off in this what-if")
		expect(body.match(/Include loan in the what-if/g)?.length).toBe(1)
		expect(body).toContain("The schedule and what the loan owes are the plan's own")
	})

	test("a loan the Baseline holds has no switch, says why, and still offers Try", () => {
		const read = baselineRead()
		if (!read.ok) throw new Error("no baseline")
		const row = {
			account: { id: "loan", name: "loan" },
			kind: "liability",
			amount: "-5000.00",
		} as const
		const held = { ...read, data: { ...read.data, rows: [...read.data.rows, row] } }
		const body = assets({ baseline: held })
		expect(body).not.toContain("Include loan in the what-if")
		expect(body).toContain("Already owed: the ledger holds this debt")
		expect(body).toContain("What if…")
	})

	test("a compact loan card says its terms changed, while its balance and paid-off month stay the plan's", () => {
		const doc = loanPlanDocument()
		const stored = loanOf(doc, "loan")
		if (stored === undefined) throw new Error("no loan")
		const edited = loanFromDraft(
			{ ...loanDraftOf(stored), principal: "400000.00" },
			{ doc, existing: stored },
		)
		if (!edited.ok) throw new Error(JSON.stringify(edited.problems))
		expect(tryLoanInWhatIf("base", HASH, stored, edited.loan)).toEqual([])
		const body = compactAssets()
		expect(body).toContain("Changed in this what-if")
		expect(body).toContain("paid off Jan 2032")
	})

	test("a compact loan card switched off is dimmed and says so once", () => {
		const spec = {
			kind: "loan",
			name: "loan",
			paths: ["accounts.loan", "flows.car-loan", "flows.car-draw"],
		} as const
		whatIfSession.setGroupOff("base", HASH, spec, spec.paths, true)
		const body = compactAssets()
		expect(body).toContain("opacity-60")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
	})
})

describe("a read-only loan Flow in a What-if session", () => {
	test("with no session a compact row states the plan's amount and frequency, with nothing marked", () => {
		const body = compactAssets(planWithOther())
		expect(body).toContain("20k")
		expect(body).toContain("once")
		expect(body).not.toContain("<s ")
		expect(body).not.toContain("Off in this what-if")
	})

	test("a compact row shows the what-if's amount with the baseline struck through", () => {
		const doc = planWithOther()
		const stored = doc.flows.find((flow) => flow.id === "bike-draw")
		if (stored === undefined) throw new Error("no read-only loan")

		expect(
			whatIfSession.tryFlow("base", HASH, {
				stored: recordOf(stored),
				edited: { ...recordOf(stored), id: stored.id, amount: "25000.00" },
			}),
		).toBe(true)

		const body = compactAssets(doc)
		expect(body).toContain("25k")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*20k/s)
	})

	test("an off compact row is dimmed and says so once", () => {
		whatIfSession.setOff("base", HASH, "flows.bike-draw", true)
		const body = compactAssets(planWithOther())
		expect(body).toContain("opacity-60")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
	})

	test("full density keeps the read-only card, with no mark", () => {
		whatIfSession.setOff("base", HASH, "flows.bike-draw", true)
		const body = assets({ doc: planWithOther() })
		expect(body).toContain("Other loan Flows")
		expect(body).toContain("Read-only")
		expect(body).not.toContain("Off in this what-if")
	})
})
