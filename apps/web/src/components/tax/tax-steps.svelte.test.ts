import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { taxSkips } from "../../client/tax-skips.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { skipKey } from "../../lib/view/tax/skips"
import { taxStepsOf } from "../../lib/view/tax/steps"
import { TAX_CLASSES } from "../../lib/view/tax-settings/groups"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import TaxSteps from "./TaxSteps.svelte"

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

const MONTH = "2026-10"
const view = taxStepsOf(DEMO, "base", null, MONTH)
if (view === null) throw new Error("the Demo has a checklist for base")

const card = (snapshot: Snapshot = DEMO): string =>
	render(TaxSteps, { props: { snapshot, plan: "base", filer: null, month: MONTH } }).body

describe("TaxSteps: the card", () => {
	test.skipIf(ONE_PLAN_MVP)("shows the CLI's figures, the rows and their links", () => {
		const body = card()
		expect(body).toContain('id="tax-steps"')
		expect(body).toContain("Lower your tax")
		expect(body).toContain("Up to")
		expect(body).toContain("91.7k")
		expect(body).toContain("0 of 7 done")
		expect(body).toContain("Put up to")
		expect(body).toContain("more into RMF")
		expect(body).toContain("more into ThaiESG")
		expect(body).toContain('href="/optimize/allowances/"')
		expect(body).toContain('href="/settings/tax/"')
		expect(body).toContain("Not in your plan yet:")
		expect(body).toContain("Show skipped (0)")
		expect(body).toContain("All allowances →")
	})

	mvpOnly("shows the CLI's figures and the visible rows, with no link to a hidden page", () => {
		const body = card()
		expect(body).toContain('id="tax-steps"')
		expect(body).toContain("Lower your tax")
		expect(body).toContain("Up to")
		expect(body).toContain("91.7k")
		expect(body).toContain("0 of 7 done")
		expect(body).toContain("Put up to")
		expect(body).toContain("more into RMF")
		expect(body).toContain("more into ThaiESG")
		expect(body).not.toContain('href="/optimize/allowances/"')
		expect(body).toContain('href="/settings/tax/"')
		expect(body).toContain("Not in your plan yet:")
		expect(body).toContain("Show skipped (0)")
		expect(body).not.toContain("All allowances →")
	})

	test("masks the header and the step figures when Hide amounts is on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = card()
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("•••••")
		expect(body).not.toContain("91.7k")
		expect(body).not.toContain("324,000.00")
	})

	test("names each Skip control after the step it skips", () => {
		const body = card()
		expect(body).toContain('aria-label="Skip: Put up to 324,000.00 more into RMF"')
		expect(body).toContain('aria-label="Skip: Claim children and parents"')
		expect(body).toContain('aria-label="Skip: Claim social security"')
		const unread = structuredClone(DEMO)
		unread.reads.allowances = {}
		if (ONE_PLAN_MVP)
			expect(card(unread)).not.toContain('aria-label="Skip: Choose the funds to check"')
		else expect(card(unread)).toContain('aria-label="Skip: Choose the funds to check"')
	})

	test("a skipped step is counted, hidden, and offered back under Show skipped", () => {
		const saved = taxSkips.keys
		taxSkips.keys = new Set([skipKey(view.planKey, "fund:allowance.retirement.rmf")])
		try {
			const body = card()
			expect(body).toContain("0 of 6 done")
			expect(body).toContain("Show skipped (1)")
			expect(body).not.toContain("more into RMF")
			expect(body).toContain("more into ThaiESG")
		} finally {
			taxSkips.keys = saved
		}
	})

	test("every skipped step says so, without a figure", () => {
		const saved = taxSkips.keys
		taxSkips.keys = new Set(view.steps.map((step) => skipKey(view.planKey, step.key)))
		try {
			const body = card()
			expect(body).toContain("Every step skipped")
			expect(body).toContain("Show skipped (7)")
			expect(body).not.toContain("0 of 0 done")
		} finally {
			taxSkips.keys = saved
		}
	})

	test("every done step says so, with no progress figure", () => {
		const done = structuredClone(DEMO)
		const allowances = done.reads.allowances["base"]
		const document = done.reads.documents["base"]
		if (allowances?.ok !== true || document?.ok !== true) throw new Error("the Demo has the reads")
		for (const row of allowances.data.allowances) row.saving = "0.00"
		for (const year of allowances.data.taxYears) year.saving = "0.00"
		document.data.scenario.taxAllowances = { stated: [...TAX_CLASSES], notStated: [] }
		const body = card(done)
		expect(body).toContain("Every step done")
		expect(body).not.toContain("7 of 7 done")
		expect(body).not.toContain("Up to")
	})
})
