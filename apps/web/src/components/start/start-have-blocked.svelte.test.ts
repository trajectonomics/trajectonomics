import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { startHave } from "../../client/start-have.svelte.js"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { haveSnapshot } from "../../lib/view/start/have-fixtures.test-support"
import StartHavePage from "../pages/StartHavePage.svelte"

const BODY = coupleBody({ accountOwners: [], pot: [], tax: null, costs: [], incomes: [] })
const SNAPSHOT = haveSnapshot(BODY, [], "0.00")
const FAILED = {
	...SNAPSHOT,
	reads: {
		...SNAPSHOT.reads,
		accounts: {
			argv: ["account", "list", "--json"],
			ok: false as const,
			error: { code: "database_busy", exitCode: 2, message: "Busy." },
		},
	},
}

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/have/")
	editSession.token = "token"
	editSession.clear()
	startHave.reset()
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startHave.reset()
})

describe("step Have & owe's blocked Next", () => {
	test("ties the reason the Accounts could not be read to Next, and to nothing while it works", () => {
		replaceSnapshot(FAILED)
		const blocked = render(StartHavePage).body
		expect(blocked).toContain('id="have-next-blocked"')
		expect(blocked).toContain('aria-describedby="have-next-blocked"')
		expect(blocked).toContain("Your accounts could not be read.")
		replaceSnapshot(SNAPSHOT)
		expect(render(StartHavePage).body).not.toContain("aria-describedby")
	})
})
