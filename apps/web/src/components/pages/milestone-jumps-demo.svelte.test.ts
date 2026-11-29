import { afterAll, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { navigations, setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { setViewingDate } from "../../client/viewing-date.svelte.js"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import { LOADING } from "../../lib/view/state"
import { jumpOptions } from "../../lib/view/viewing-date/jump"
import { viewingRange } from "../../lib/view/viewing-date/range"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import TaxPage from "./TaxPage.svelte"

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})
beforeEach(() => {
	replaceSnapshot(DEMO)
	navigations.length = 0
	setTestUrl("http://127.0.0.1/tax/?demo=1&scenario=base")
})

/** The Tax page as its route renders it, with the Demo Snapshot the hosted build reads. */
function page(): string {
	return render(TaxPage, {
		props: {
			scenario: "base",
			returned: "",
			onReturn: () => {},
			onScenario: () => {},
			at: "",
		},
	}).body
}

test("the Tax page leaves the viewing date to the top bar, whose menu holds the reached Milestones", () => {
	const body = page()
	expect(body).not.toContain('aria-haspopup="menu"')
	expect(body).not.toContain('id="viewing-month-select"')
	const ids = jumpOptions(DEMO, "base", viewingRange(DEMO.params)).map((one) => one.id)
	expect(ids).toContain("milestone:car-paid-off")
	expect(ids).toContain("milestone:net-worth-ten-million")
	expect(pickerJumps(DEMO, "base")?.reached.length).toBe(2)
})

test("picking the first reached Milestone writes its month to the address", async () => {
	const first = pickerJumps(DEMO, "base")?.reached[0]
	if (first === undefined) throw new Error("the Demo has a reached Milestone")
	await setViewingDate(first.month, viewingRange(DEMO.params))
	expect(navigations.at(-1)).toBe(`/tax/?demo=1&scenario=base&at=${first.month}`)
	expect(first.month).toBe("2031-01")
})
