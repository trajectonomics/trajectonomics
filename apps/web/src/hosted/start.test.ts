import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { demoSnapshotJson } from "../../scripts/demo-snapshot"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { snapshotLoader } from "../client/browser"
import { editSession } from "../client/edit.svelte"
import { replaceSnapshot } from "../client/snapshot.svelte"
import StartTaxPage from "../components/pages/StartTaxPage.svelte"
import StartGate from "../components/shell/StartGate.svelte"
import { snapshot } from "../lib/contract"
import { LOADING } from "../lib/view/state"
import { pageTitle, routePath } from "./routes"
import { editsShown } from "./shown"

const DEMO = snapshot.parse(await demoSnapshotJson())

const page = createRawSnippet(() => ({ render: () => "<p>the start screen</p>" }))

beforeEach(() => {
	// The hosted build holds no token at all (its edit client is the twin), so the gate never moves a visitor.
	editSession.token = null
	replaceSnapshot(DEMO)
})

afterAll(() => {
	editSession.token = null
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

describe("the hosted Demo's start screens", () => {
	test("titles every start route under the base path", () => {
		expect(pageTitle("/demo/start/")).toBe("Welcome")
		expect(pageTitle("/demo/start/you/")).toBe("You")
		expect(pageTitle("/demo/start/work/")).toBe("Work")
		expect(pageTitle("/demo/start/spending/")).toBe("Spending")
		expect(pageTitle("/demo/start/have/")).toBe("Have & owe")
		expect(pageTitle("/demo/start/tax/")).toBe("Tax")
		expect(pageTitle("/demo/start/stop/")).toBe("Stop")
		expect(pageTitle("/demo/start/life/")).toBe("Your life")
	})

	test("strips the base path from a start route", () => {
		expect(routePath("/demo/start/")).toBe("/start/")
		expect(routePath("/demo/start/you/")).toBe("/start/you/")
	})

	test("draws the Tax step read-only, with saving off", () => {
		setTestUrl("http://127.0.0.1/demo/start/tax/?demo=1")
		const body = render(StartTaxPage).body
		expect(body).toContain("Let's check your tax")
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).not.toContain("Next: when you stop")
	})

	test("draws the Start controls, but the gate never sends a visit through", () => {
		expect(editsShown(editSession.token, "")).toBe(true)
		for (const path of ["/demo/start/", "/demo/start/you/"]) {
			setTestUrl(`http://127.0.0.1${path}?demo=1`)
			const body = render(StartGate, { props: { children: page } }).body
			expect(body).toContain("the start screen")
			expect(body).not.toContain("Loading…")
		}
	})
})
