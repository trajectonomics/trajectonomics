import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startSession } from "../../client/start.svelte.js"
import { emptyLedger, noLedger } from "../../lib/view/start/fixtures.test-support"
import { ledgerRefusal } from "../../lib/view/start/refusal"
import { planLedger } from "../../lib/view/start/route-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartPage from "./StartPage.svelte"

const page = (): string => render(StartPage).body

beforeEach(() => {
	replaceSnapshot(noLedger())
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSession.reset()
	startSession.resumeSeen = false
	setTestUrl("http://127.0.0.1/start/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.busy = false
	editSession.clear()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("the Welcome screen with no ledger", () => {
	test("draws the one heading, the six-step line, Start and the ledger's path", () => {
		const body = page()
		expect(body).toContain("See your life and money in one picture")
		expect(body).toContain("Six short steps, about 5 minutes.")
		expect(body).toContain("Stays on this computer, in")
		expect(body).toContain("/home/me/.traj/traj.db")
		expect(body).toContain("Already use openretire in a terminal?")
		expect(body).toContain("TRAJ_HOME")
		expect(body).not.toMatch(/<button[^>]*\sdisabled[\s=>]/)
	})

	test("turns Start off and says it is setting up while the Edit runs", () => {
		editSession.busy = true
		const body = page()
		expect(body).toMatch(/<button[^>]*\sdisabled[^>]*>Start<\/button>/)
		expect(body).toContain('role="status"')
		expect(body).toContain("Setting up…")
	})

	test("says the CLI's refusal, with its hint, above Start", () => {
		for (const code of [
			"default_home_refused",
			"permission_denied",
			"not_a_directory",
			"disk_full",
			"database_corrupt",
		]) {
			startSession.refusal = ledgerRefusal(
				{ code, exitCode: 2, message: `It said ${code}.`, hint: "Try this next." },
				null,
			)
			const body = page()
			expect(body).toContain(`It said ${code}.`)
			expect(body).toContain("Try this next.")
			expect(body).toContain("data-cli")
		}
	})
})

describe("the Welcome screen where a page cannot write", () => {
	test("draws Start switched off beside See the steps, says saving is off, and draws no ledger path", () => {
		replaceSnapshot(emptyLedger())
		editSession.token = null
		const body = page()
		expect(body).toMatch(/<button[^>]*\sdisabled[^>]*>Start<\/button>/)
		expect(body).toContain("See the steps")
		expect(body).toContain('href="/start/you/"')
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).toContain("openretire dashboard")
		expect(body).not.toContain("Stays on this computer")
		expect(body).not.toContain("Already use openretire in a terminal?")
	})
})

describe("the Welcome screen on a plan made in traj", () => {
	test("says the one sentence and links the Plan page, with no step content", () => {
		replaceSnapshot(planLedger({ name: "base", parts: { household: null } }))
		const body = page()
		expect(body).toContain("Your plan was made in openretire.")
		expect(body).toContain("Change it on Plan.")
		expect(body).toContain('href="/projection/"')
		expect(body).not.toContain("See your life and money in one picture")
		expect(body).not.toContain("Who's in your plan?")
	})
})
