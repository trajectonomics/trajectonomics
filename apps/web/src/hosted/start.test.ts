import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../scripts/demo-snapshot"
import { editSession } from "../client/edit.svelte"
import { snapshot } from "../lib/contract"
import { startRedirect } from "../lib/view/start/route"
import { pageTitle, routePath } from "./routes"
import { editsShown } from "./shown"

const DEMO = snapshot.parse(await demoSnapshotJson())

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

	test("draws the Start controls, but never sends a visit through the gate", () => {
		expect(editsShown(editSession.token, "")).toBe(true)
		// The hosted build draws the controls and the fence switches them off; with no token nothing may save, so the
		// gate stays on the start screen rather than bouncing the visitor to Home.
		const editable = editsShown(editSession.token, "") && editSession.token !== null
		expect(editable).toBe(false)
		for (const path of ["/demo/start/", "/demo/start/you/"]) {
			expect(
				startRedirect({
					snapshot: DEMO,
					path: routePath(path),
					editable,
					resumeSeen: false,
				}),
			).toBeNull()
		}
	})
})
