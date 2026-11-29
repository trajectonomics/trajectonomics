import { afterAll, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import OverviewPage from "./OverviewPage.svelte"

useSessionHooks()

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})
beforeEach(() => replaceSnapshot(DEMO))

/** The viewing month is set in the address but no key has been pressed, so the offset is a fixed 53 months. */
const PROPS = { scenario: "base", at: "2031-06" }

test("a lens on the selected plan hides the marker and leaves the greeting plain", async () => {
	setTestUrl("http://127.0.0.1/?at=2031-06&scenario=base")
	await openDemoSession("base")
	const body = render(OverviewPage, { props: PROPS }).body
	expect(body).not.toContain("data-viewing-marker")
	// The big label and the stop flag still draw: the label falls back to the As-of month under a lens.
	expect(body).toMatch(/data-focus-answer="true"[^>]*>Oct 2026</)
	expect(body).toContain("data-focus-stop")
	expect(body).toContain("Hello there, this is your current situation")
	expect(body).not.toContain("where you'll be")
})

test("without a lens the marker is drawn and the greeting carries the offset", () => {
	setTestUrl("http://127.0.0.1/?at=2031-06&scenario=base")
	const body = render(OverviewPage, { props: PROPS }).body
	expect(body).toContain("data-viewing-marker")
	expect(body).toContain("where you'll be")
})
