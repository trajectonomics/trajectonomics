import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { startStop } from "../../client/start-stop.svelte.js"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../lib/edit/setup-fixtures.test-support"
import { UNREACHABLE } from "../../lib/view/fi/fixtures.test-support"
import { stopSnapshot } from "../../lib/view/start/stop-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartStopPage from "../pages/StartStopPage.svelte"

/** The couple with a stored stop at the CLI's FI age: the page reads back. */
const COUPLE = stopSnapshot(coupleBody({ stopAge: 33 }), { stopDate: "2036-06-30" })
/** A single person with a child and no earned income: no partner, and nothing stops. */
const SINGLE = stopSnapshot(setupBody({ stopAge: null, incomes: [] }))
/** A plan whose FI no stop age reaches: 60 is the default. */
const LATE = stopSnapshot(coupleBody({ stopAge: null }), { fi: UNREACHABLE.insufficientMoney })

const page = (): string => render(StartStopPage).body

beforeEach(() => {
	replaceSnapshot(COUPLE)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startStop.reset()
	setTestUrl("http://127.0.0.1/start/stop/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startStop.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("step Stop's form", () => {
	test("heads the step and offers the ages with the stored one selected", () => {
		const body = page()
		expect(body).toContain("When could you stop working?")
		expect(body).toContain('id="stop-age"')
		expect(body).toContain('<option value="33" selected="">33 · Jun 2036</option>')
		expect(body).toContain("Stop at 33 · Jun 2036")
		expect(body).toContain("See my life")
	})

	test("says the FI hint and the partner's same-month line", () => {
		const body = page()
		expect(body).toContain("Your money lasts if you stop from Mar 2036.")
		expect(body).toContain("Ton stops work the same month, at 34.")
		expect(body).toContain("stop age")
	})

	test("labels a single person's select and says nobody earns from work", () => {
		replaceSnapshot(SINGLE)
		const body = page()
		expect(body).toContain("Stop working at")
		expect(body).toContain("Nobody in your plan earns from work, so nothing stops at this age.")
	})

	test("defaults to 60 when no stop age lasts, and says so", () => {
		replaceSnapshot(LATE)
		const body = page()
		expect(body).toContain('<option value="60" selected="">60 · Jun 2063</option>')
		expect(body).toContain("No stop age lasts to your plan's end yet. 60 is a place to start.")
	})

	test("warns before the FI month when the visit chooses an earlier age", () => {
		startStop.choose(COUPLE, 30)
		expect(page()).toContain("That's before Mar 2036. A later age keeps your money lasting.")
	})

	test("lands the CLI's stop refusal under the select", () => {
		startStop.refusal = {
			row: "stop",
			message: "The stop age is not valid.",
			hint: null,
			fromCli: true,
		}
		const body = page()
		expect(body).toContain("The stop age is not valid.")
		expect(body).not.toContain('id="stop-age-problem"')
	})

	test("draws the form read-only, with the link into Your life and no submit", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).toContain("disabled")
		expect(body).toContain('href="/start/life/"')
		expect(body).not.toContain('type="submit"')
	})

	test("hides a narrow segment's word on a phone, and keeps it in the title", () => {
		startStop.choose(COUPLE, 40)
		const body = page()
		expect(body).toContain("hidden sm:flex")
		expect(body).toContain('title="Work"')
	})

	test("draws a hairline for the stop and for every mark below the axis", () => {
		replaceSnapshot(
			stopSnapshot(coupleBody({ stopAge: 33 }), {
				stopDate: "2036-06-30",
				runsOut: { date: "2040-01-31", unmet: "1.00" },
			}),
		)
		const body = page()
		for (const key of ["stop", "today", "fi", "runsOut"]) {
			expect(body).toContain(`data-timeline-line="${key}"`)
		}
	})

	test("says the plan ends before any stop age, and links back to You", () => {
		const short = coupleBody({
			stopAge: null,
			people: coupleBody().people.map((person) =>
				person.role === "holder" ? { ...person, lifeExpectancy: 10 } : person,
			),
		})
		replaceSnapshot(stopSnapshot(short))
		const body = page()
		expect(body).toContain("Your plan ends before any stop age.")
		expect(body).toContain('href="/start/you/"')
		expect(body).not.toContain('id="stop-age"')
	})
})
