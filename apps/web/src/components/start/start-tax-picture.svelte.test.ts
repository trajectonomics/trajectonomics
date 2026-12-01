import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { startTax } from "../../client/start-tax.svelte.js"
import { setClaim, setKind } from "../../client/start-tax-actions"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { CHILD } from "../../lib/edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../lib/edit/setup-tax-fixtures.test-support"
import {
	COUPLE_TAX_PROFILE,
	taxSnapshot,
	taxYear,
} from "../../lib/view/start/tax-fixtures.test-support"
import { TAX_WORDS } from "../../lib/view/start/tax-words"
import StartTaxPage from "../pages/StartTaxPage.svelte"

/** A hash the snapshot fixtures state, so a claim typed this visit is stamped to it. */
const HASH = `jcs1:sha256:${"a".repeat(64)}`

/** The couple, untaxed. */
const COUPLE = taxSnapshot(coupleBody({ tax: null }))
/** The taxed couple whose projection states a full 2027: the step shows the CLI's figure. */
const SAVED = taxSnapshot(coupleBody({ tax: COUPLE_TAX }), {
	tax: COUPLE_TAX_PROFILE,
	taxYears: [
		taxYear({ from: "2026-01-01", partial: true }),
		taxYear({ filer: "me" }),
		taxYear({ filer: "partner", due: "0.00" }),
	],
})
/** The couple with a parent who turns 68 this year. */
const PARENT = taxSnapshot(
	coupleBody({
		tax: null,
		people: [
			...coupleBody().people,
			{ ...CHILD, id: "dep-2", name: "Som", relation: "parent" as const, born: "1958-02" },
		],
	}),
)

const page = (): string => render(StartTaxPage).body

beforeEach(() => {
	replaceSnapshot(COUPLE)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startTax.reset()
	setTestUrl("http://127.0.0.1/start/tax/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startTax.reset()
})

describe("step Tax's disclosure and picture", () => {
	test("names the insurance disclosure's return, and keeps a parent's health insurance for a parent", () => {
		expect(page()).toContain("Insurance and home loan for Ploy (optional)")
		expect(page()).not.toContain("Parents' health insurance a year ฿")
		replaceSnapshot(PARENT)
		expect(page()).toContain("Parents' health insurance a year ฿")
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		replaceSnapshot(
			taxSnapshot(coupleBody({ tax: joint }), {
				tax: { ...COUPLE_TAX_PROFILE, filingStatus: "married_joint" },
			}),
		)
		expect(page()).toContain("Insurance and home loan for you two (optional)")
	})

	test("draws the children select only when the household has a child", () => {
		expect(page()).toContain("Children Ploy claims")
		const noChild = coupleBody({
			people: coupleBody().people.filter((one) => one.id !== "dep-1"),
			costs: [],
		})
		replaceSnapshot(taxSnapshot(noChild))
		expect(page()).not.toContain("Children Ploy claims")
	})

	test("keeps the disclosure's message while it is closed: Next opens it", async () => {
		const body = coupleBody({ tax: null })
		const snapshot = taxSnapshot(body, { contentHash: HASH, householdHash: HASH })
		replaceSnapshot(snapshot)
		setClaim(startTax, snapshot, "me", "lifeInsurance", "12,5")
		await startTax.save(snapshot)
		const pageBody = page()
		expect(pageBody).toContain("Enter an amount such as 12500 or 12500.50.")
		const disclosure =
			/<details[^>]*>\s*<summary[^>]*>Insurance and home loan/.exec(pageBody)?.[0] ?? ""
		expect(disclosure).not.toMatch(/\bopen\b/)
	})

	test("draws a removed child's stored claim with the line that says how to clear it", () => {
		const noChild = coupleBody({
			people: coupleBody().people.filter((one) => one.id !== "dep-1"),
			costs: [],
			tax: null,
		})
		replaceSnapshot(taxSnapshot(noChild, { tax: COUPLE_TAX_PROFILE }))
		const body = page()
		expect(body).toContain("Children Ploy claims")
		expect(body).toContain(TAX_WORDS.taxNoChildStored)
	})

	test("draws no Tax box and no Tax: after Next without an income", () => {
		replaceSnapshot(taxSnapshot(coupleBody({ incomes: [], tax: null })))
		const body = page()
		expect(body).not.toContain("Tax: after Next")
		expect(body).not.toContain("data-tax-box")
	})

	test("draws a business income's 40(8) note outside its kind list's details", () => {
		const body = coupleBody({ tax: null })
		const snapshot = taxSnapshot(body, { contentHash: HASH, householdHash: HASH })
		replaceSnapshot(snapshot)
		setKind(startTax, snapshot, "in-1", "income.section40_8.general")
		const rendered = page()
		const note = rendered.indexOf(TAX_WORDS.taxNote408)
		expect(note).toBeGreaterThan(-1)
		expect(rendered.lastIndexOf("</details>", note)).toBeGreaterThan(
			rendered.lastIndexOf("<details", note),
		)
	})

	test("opens the disclosure on a CLI refusal at one of its fields", () => {
		startTax.refusal = {
			row: "lifeInsurance",
			message: "That insurance is too large.",
			hint: null,
			fromCli: true,
		}
		const body = page()
		expect(body).toMatch(/<details[^>]*open[^>]*>/)
		expect(body).toContain("That insurance is too large.")
	})

	test("reads Tax: after Next before a save, and the figure's own line after one", () => {
		expect(page()).toContain("Tax: after Next")
		replaceSnapshot(SAVED)
		const saved = page()
		expect(saved).toContain("Ploy ฿475 · Ton no tax")
		expect(saved).not.toContain("Tax: after Next")
		for (const word of ["costs", "allowances", "taxable"]) expect(saved).toContain(word)
	})

	test("hides the figure as soon as a draft edits the answers", () => {
		replaceSnapshot(SAVED)
		setClaim(startTax, SAVED, "me", "socialSecurity", "10500")
		const body = page()
		expect(body).toContain("Tax: after Next")
		expect(body).not.toContain("data-tax-figure")
	})
})
