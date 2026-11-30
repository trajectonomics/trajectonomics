import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import type { Read } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import TaxFocus from "./TaxFocus.svelte"

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

const READ = DEMO.reads.projections["base"]
const ALLOWANCES = DEMO.reads.allowances["base"]
if (READ === undefined) throw new Error("the Demo has a projection for base")

describe("TaxFocus", () => {
	test.skipIf(ONE_PLAN_MVP)(
		"labels the section with the tax, its due date and the saving, and offers Save up to",
		() => {
			const { body } = render(TaxFocus, {
				props: { read: READ, allowances: ALLOWANCES, plan: "base", month: "2026-10" },
			})
			expect(body).toContain(
				"How much tax for 2026? 99k THB due 31 Mar 2027. You could still save 91.7k THB.",
			)
			expect(body).toContain("data-focus-answer")
			expect(body).toContain("99k")
			expect(body).toContain("Due 31 Mar 2027")
			expect(body).toContain(">Save ")
			expect(body).toContain("91.7k")
			expect(body.match(/data-primary-action/g)).toHaveLength(1)
			expect(body).toContain('href="/optimize/allowances/"')
			expect(body).toContain(">Save up to 91.7k →<")
			expect(body).toContain("data-tax-rate-steps")
			expect(body).toContain("data-tax-rate-facts")
			expect(body).toContain("Your rate")
			expect(body).toContain("of income paid in tax")
			expect(body).toContain("Taxed at each rate")
			expect(body).not.toContain("What this rate means")
			expect(body).not.toContain(">Top rate<")
		},
	)

	mvpOnly(
		"labels the section with the tax, its due date and the saving, with no Save action under the MVP",
		() => {
			const { body } = render(TaxFocus, {
				props: { read: READ, allowances: ALLOWANCES, plan: "base", month: "2026-10" },
			})
			expect(body).toContain(
				"How much tax for 2026? 99k THB due 31 Mar 2027. You could still save 91.7k THB.",
			)
			expect(body).toContain("data-focus-answer")
			expect(body).toContain("99k")
			expect(body).toContain("Due 31 Mar 2027")
			expect(body).not.toContain(">Save ")
			expect(body).toContain("91.7k")
			expect(body.match(/data-primary-action/g) ?? []).toHaveLength(0)
			expect(body).not.toContain('href="/optimize/allowances/"')
			expect(body).not.toContain("Save up to")
			expect(body).toContain("data-tax-rate-steps")
			expect(body).toContain("data-tax-rate-facts")
			expect(body).toContain("Your rate")
			expect(body).toContain("of income paid in tax")
			expect(body).toContain("Taxed at each rate")
			expect(body).not.toContain("What this rate means")
			expect(body).not.toContain(">Top rate<")
		},
	)

	test("offers no action when the read states no saving above zero", () => {
		const { body } = render(TaxFocus, { props: { read: READ, plan: "base", month: "2026-10" } })
		expect(body).toContain("How much tax for 2026? 99k THB due 31 Mar 2027.")
		expect(body).not.toContain("You could still save")
		expect(body).not.toContain("data-primary-action")
	})

	mvpOnly("masks the tax and the saving with no Save action under the MVP", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = render(TaxFocus, {
				props: { read: READ, allowances: ALLOWANCES, plan: "base", month: "2026-10" },
			}).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(
			"How much tax for 2026? The amount is hidden. Due 31 Mar 2027. You could still save an amount that is hidden.",
		)
		expect(body).toContain("•••••")
		expect(body).not.toContain("99k")
		expect(body).not.toContain("91.7k")
		expect(body).not.toContain("150k")
		expect(body).not.toContain("Save up to")
	})

	test.skipIf(ONE_PLAN_MVP)("masks the tax and the saving with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = render(TaxFocus, {
				props: { read: READ, allowances: ALLOWANCES, plan: "base", month: "2026-10" },
			}).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(
			"How much tax for 2026? The amount is hidden. Due 31 Mar 2027. You could still save an amount that is hidden.",
		)
		expect(body).toContain("•••••")
		expect(body).not.toContain("99k")
		expect(body).not.toContain("91.7k")
		expect(body).not.toContain("150k")
		expect(body).toContain(">Save up to ••••• →<")
	})

	test("has no focus point for a plan with no tax rules", () => {
		const read: Read<never> = {
			argv: ["projection", "run", "--json"],
			ok: false,
			error: { code: "LEDGER_EMPTY", exitCode: 2, message: "The ledger is empty." },
		}
		const { body } = render(TaxFocus, { props: { read, plan: "base", month: "2026-10" } })
		expect(body).toContain("The tax of base could not be read")
		expect(body).not.toContain("data-focus-section")
	})
})
