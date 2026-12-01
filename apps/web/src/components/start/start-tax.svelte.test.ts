import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { startTax } from "../../client/start-tax.svelte.js"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { CHILD, setupBody } from "../../lib/edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../lib/edit/setup-tax-fixtures.test-support"
import { COUPLE_TAX_PROFILE, taxSnapshot } from "../../lib/view/start/tax-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartTaxPage from "../pages/StartTaxPage.svelte"

const FIRST = coupleBody().incomes[0]!

/** The couple, untaxed and married, with two earners. */
const COUPLE = taxSnapshot(coupleBody({ tax: null }))
/** The couple with a stored tax: Skip is gone and the step reads back. */
const TAXED = taxSnapshot(coupleBody({ tax: COUPLE_TAX }), { tax: COUPLE_TAX_PROFILE })
/** An unmarried pair with two earners. */
const UNMARRIED = taxSnapshot(coupleBody({ married: undefined, tax: null }))
/** A married pair with one earner. */
const SPOUSE = taxSnapshot(coupleBody({ married: true, tax: null, incomes: [FIRST] }))
/** A single person with a child. */
const SINGLE = taxSnapshot(setupBody())
/** A person with an income named by hand, whose kind nobody chose. */
const OTHER = taxSnapshot(setupBody({ incomes: [{ ...setupBody().incomes[0]!, label: "Rent" }] }))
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
/** A plan with no income at all. */
const NO_INCOME = taxSnapshot(coupleBody({ married: undefined, tax: null, incomes: [] }))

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

afterAll(() => snapshotLoader.replace(LOADING))

describe("step Tax's questions", () => {
	test("asks about marriage only with a partner, and about filing only when married with two earners", () => {
		expect(page()).toContain("Are you two legally married?")
		expect(page()).toContain("How do you file?")
		replaceSnapshot(SINGLE)
		expect(page()).not.toContain("Are you two legally married?")
		expect(page()).not.toContain("How do you file?")
		replaceSnapshot(SPOUSE)
		expect(page()).toContain("Are you two legally married?")
		expect(page()).not.toContain("How do you file?")
		expect(page()).toContain("Ton has no income, so Ploy gets the spouse allowance.")
	})

	test("says each of an unmarried pair files their own return", () => {
		replaceSnapshot(UNMARRIED)
		expect(page()).toContain("Each of you files your own return.")
		expect(page()).not.toContain("How do you file?")
	})

	test("heads a joint return You two, and draws one card", () => {
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		const body = coupleBody({ tax: joint })
		replaceSnapshot(
			taxSnapshot(body, { tax: { ...COUPLE_TAX_PROFILE, filingStatus: "married_joint" } }),
		)
		expect(page()).toContain("You two")
		expect(page().match(/data-tax-return/g)?.length).toBe(1)
	})

	test("writes the no-income sentence and no question", () => {
		replaceSnapshot(NO_INCOME)
		const body = page()
		expect(body).toContain("Nobody has an income yet, so there's no tax to set up.")
		expect(body).toContain("Next: when you stop")
		expect(body).not.toContain("Are you two legally married?")
	})
})

describe("step Tax's cards", () => {
	test("opens the kind list on Change, with the design's choices and a focusable Change control", () => {
		const body = page()
		expect(body).toContain('id="tax-change-me-in-1"')
		expect(body).toContain("Salary and wages · 40(1)")
		expect(body).toContain("Fees for services · 40(2)")
		expect(body).toContain("Tax-free (gift, scholarship)")
		expect(body).toContain("Change")
	})

	test("opens a kind list nobody chose, and blocks Next on that row", async () => {
		replaceSnapshot(OTHER)
		expect(page()).toMatch(/<details[^>]*open/)
		await startTax.save(OTHER)
		const body = page()
		expect(body).toContain('id="tax-kind-me-in-1-problem"')
		expect(body).toContain("Choose how Rent is taxed, or skip.")
	})

	test("names a shared income's controls by their card, so no id is drawn twice", async () => {
		const shared = { ...FIRST, label: "Rent", owner: "shared" as const }
		const snapshot = taxSnapshot(coupleBody({ tax: null, incomes: [shared] }))
		replaceSnapshot(snapshot)
		await startTax.save(snapshot)
		const body = page()
		const ids = [...body.matchAll(/ id="([^"]+)"/g)].map((found) => found[1])
		expect(ids).toContain("tax-change-partner-in-1")
		expect(ids).toContain("tax-kind-partner-in-1-problem")
		expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
	})

	test("shows the social security chip and hint, and only for a 40(1) earner", () => {
		expect(page()).toContain("Most employees: ฿10,500")
		expect(page()).toContain("฿875 a month on your payslip is ฿10,500 a year.")
		replaceSnapshot(SINGLE)
		expect(page()).toContain("Most employees: ฿10,500")
	})

	test("shows Parents only when a parent turns 60 or more this year", () => {
		expect(page()).not.toContain("Parents Ploy claims")
		replaceSnapshot(PARENT)
		expect(page()).toContain("Parents Ploy claims")
		expect(page()).toContain("Parents Ton claims")
	})
})

describe("step Tax's Next, Skip and refusals", () => {
	test("shows Skip only while the plan is untaxed", () => {
		expect(page()).toContain("Skip for now")
		replaceSnapshot(TAXED)
		expect(page()).not.toContain("Skip for now")
	})

	test("draws a refusal on its field and a whole-tax one above Next", () => {
		startTax.refusal = {
			row: "socialSecurity",
			message: "That social security is too large.",
			hint: null,
			fromCli: true,
		}
		expect(page()).toContain('id="tax-ss-me-problem"')
		expect(page()).toContain("That social security is too large.")
		startTax.refusal = {
			row: "tax",
			message: "The tax could not be written.",
			hint: null,
			fromCli: true,
		}
		const body = page()
		expect(body).not.toContain('id="tax-ss-me-problem"')
		expect(body).toContain("The tax could not be written.")
	})

	test("draws the form read-only with SavingOff on a page that cannot write", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).not.toContain("Next: when you stop")
		expect(body).toContain("Skip for now")
		expect(body).toContain("Salary and wages · 40(1)")
	})
})
