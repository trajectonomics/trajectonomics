import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startSession } from "../../client/start.svelte.js"
import { emptyLedger } from "../../lib/view/start/fixtures.test-support"
import { flow, planLedger } from "../../lib/view/start/route-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartLifePage from "./StartLifePage.svelte"
import StartStepPage from "./StartStepPage.svelte"

const stepPage = (step: "you" | "work" | "tax"): string =>
	render(StartStepPage, { props: { step } }).body
const lifePage = (): string => render(StartLifePage).body

beforeEach(() => {
	replaceSnapshot(emptyLedger())
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSession.reset()
	startSession.resumeSeen = false
	setTestUrl("http://127.0.0.1/start/you/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("a setup step", () => {
	test("draws the step bar, the heading and Next, with no Back on You", () => {
		const body = stepPage("you")
		expect(body).toContain("Who's in your plan?")
		expect(body).toContain('<nav aria-label="Steps"')
		expect(body).toContain('aria-current="step"')
		expect(body).toContain("You · 1 of 6")
		expect(body).toContain("Next: work")
		expect(body).toContain('href="/start/work/"')
		expect(body).toContain("Overview")
		expect(body).toContain('href="/"')
		expect(body).not.toContain(">Back<")
		expect(body).not.toContain("Saving is off")
	})

	test("puts Back on every step after You, beside the way back to Overview", () => {
		const body = stepPage("work")
		expect(body).toContain(">Back<")
		expect(body).toContain('href="/start/you/"')
		expect(body).toContain("Overview")
		expect(body).toContain('href="/"')
		expect(body).toContain("Next: spending")
	})

	test("counts the tax step fifth of six", () => {
		const body = stepPage("tax")
		expect(body).toContain("Tax · 5 of 6")
		expect(body).toContain("Let's check your tax")
	})

	test("links the steps already done", () => {
		replaceSnapshot(planLedger({ parts: { flows: [flow("in-1", "income")] } }))
		const body = stepPage("tax")
		expect(body).toContain('href="/start/you/"')
		expect(body).toContain('href="/start/work/"')
	})

	test("draws the layout with saving off where a page cannot write", () => {
		editSession.token = null
		expect(stepPage("you")).toContain("Saving is off here. To save, run")
	})

	test("says the one sentence for a plan made in traj, with no step content", () => {
		replaceSnapshot(planLedger({ name: "base", parts: { household: null } }))
		const body = stepPage("you")
		expect(body).toContain("Your plan was made in openretire.")
		expect(body).toContain("Change it on Plan.")
		expect(body).toContain('href="/projection/"')
		expect(body).not.toContain("Who's in your plan?")
	})

	test("shows the plan list's own error, not the made-in-openretire sentence, when it could not be read", () => {
		replaceSnapshot({
			...emptyLedger(),
			reads: {
				...emptyLedger().reads,
				scenarios: {
					argv: ["scenario", "list", "--json"],
					ok: false,
					error: { code: "database_busy", exitCode: 2, message: "The plan list is busy." },
				},
			},
		})
		const body = stepPage("you")
		expect(body).toContain("Plans could not be read")
		expect(body).toContain("The plan list is busy.")
		expect(body).not.toContain("Your plan was made in openretire.")
	})
})

describe("Your life", () => {
	test("draws its heading and the way into the Dashboard", () => {
		const body = lifePage()
		expect(body).toContain("Your life")
		expect(body).toContain("Open my Dashboard")
		expect(body).toContain('href="/"')
		expect(body).toContain('href="/start/you/"')
	})
})
