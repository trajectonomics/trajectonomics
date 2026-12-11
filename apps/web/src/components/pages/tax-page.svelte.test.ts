import { afterAll, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import TaxPage from "./TaxPage.svelte"

// The Snapshot store and the address are shared by every test file in the process, so they are put back.
afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})
beforeEach(() => replaceSnapshot(DEMO))

/** The page as its route renders it: the address names the month, and the page is handed the same `?at=` text. */
function page(at: string): string {
	const query = at === "" ? "" : `&at=${at}`
	setTestUrl(`http://127.0.0.1/tax/?demo=1&scenario=base${query}`)
	return render(TaxPage, {
		props: {
			scenario: "base",
			returned: "",
			onReturn: () => {},
			at,
		},
	}).body
}

test("passes the month ?at= names, not the As-of month, to the page's body", () => {
	const body = page("2030-06")
	expect(body).toContain("Tax for 2030")
	expect(body).not.toContain("Tax for 2026")
	expect(body).toContain("How much tax for 2030?")
	expect(body).toContain("Change my tax details")
	expect(body).toContain('href="/settings/tax/?demo=1&amp;scenario=base&amp;at=2030-06"')
})
