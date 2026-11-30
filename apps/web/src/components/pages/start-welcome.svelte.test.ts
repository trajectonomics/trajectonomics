import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { demoSnapshotText } from "../../../scripts/demo-snapshot"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startSession } from "../../client/start.svelte.js"
import { type Snapshot, snapshot as snapshotSchema } from "../../lib/contract"
import { noLedger } from "../../lib/view/start/fixtures.test-support"
import { ledgerRefusal } from "../../lib/view/start/refusal"
import { LOADING } from "../../lib/view/state"
import StartPage from "./StartPage.svelte"

const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))
const page = (): string => render(StartPage).body

beforeEach(() => {
	replaceSnapshot(noLedger())
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSession.reset()
	startSession.accountsSeen = false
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
	test("draws the sentence, the three steps, the duration and the ledger's path", () => {
		const body = page()
		expect(body).toContain("See your money in one picture")
		expect(body).toContain("Add what you have and owe, then see when you could stop working.")
		expect(body).toContain('aria-label="What comes next"')
		for (const step of ["Accounts", "Plan", "Your answer"]) expect(body).toContain(step)
		expect(body).toContain("About 5 minutes")
		expect(body).toContain("Stays on this computer, in")
		expect(body).toContain("/home/me/.traj/traj.db")
		expect(body).toContain("Already use traj in a terminal?")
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

describe("the Welcome screen on the Demo", () => {
	test("turns Start off, says saving is off, and draws no ledger path", () => {
		replaceSnapshot(DEMO)
		editSession.token = null
		setTestUrl("http://127.0.0.1/start/?demo=1")
		const body = page()
		expect(body).toMatch(/<button[^>]*\sdisabled[^>]*>Start<\/button>/)
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).toContain("traj dashboard")
		expect(body).not.toContain("Stays on this computer")
		expect(body).not.toContain("Already use traj in a terminal?")
	})
})
