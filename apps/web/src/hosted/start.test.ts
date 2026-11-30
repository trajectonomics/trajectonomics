import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../scripts/demo-snapshot"
import { editSession } from "../client/edit.svelte"
import { snapshot } from "../lib/contract"
import { startRedirect } from "../lib/view/start/route"
import { pageTitle, routePath } from "./routes"
import { editsShown } from "./shown"

const DEMO = snapshot.parse(await demoSnapshotJson())

describe("the hosted Demo's start screens", () => {
	test("titles both start pages under the base path", () => {
		expect(pageTitle("/demo/start/")).toBe("Welcome")
		expect(pageTitle("/demo/start/accounts/")).toBe("Accounts")
	})

	test("strips the base path from a start route", () => {
		expect(routePath("/demo/start/")).toBe("/start/")
		expect(routePath("/demo/start/accounts/")).toBe("/start/accounts/")
	})

	test("draws the Start controls, but never sends a visit through the gate", () => {
		expect(editsShown(editSession.token, "")).toBe(true)
		// The hosted build draws the controls and the fence switches them off; with no token nothing may save, so the
		// gate stays on the Start screen rather than bouncing the visitor to Home.
		const editable = editsShown(editSession.token, "") && editSession.token !== null
		expect(editable).toBe(false)
		expect(
			startRedirect({
				snapshot: DEMO,
				path: routePath("/demo/start/"),
				editable,
				accountsSeen: false,
			}),
		).toBeNull()
	})
})
