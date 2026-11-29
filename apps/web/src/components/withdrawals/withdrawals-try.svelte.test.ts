import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { fakeServer, HASH, held, settle, useSessionHooks } from "../../client/what-if.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import WithdrawalsBody from "./WithdrawalsBody.svelte"

useSessionHooks()

/** The page at the As-of month, with the what-if session's try beside the saved plan. */
const page = () =>
	render(WithdrawalsBody, {
		props: { snapshot: DEMO, scenario: "base", month: "2026-10", terms: "both", onTerms: () => {} },
	}).body

beforeEach(() => snapshotLoader.replace(LOADING))
afterEach(() => {
	editSession.error = null
})

describe("trying another way", () => {
	test("a what-if shows its figures beside the saved plan's, and marks only the saved plan", async () => {
		fakeServer()
		whatIfSession.tryFlow("base", HASH, {
			stored: undefined,
			edited: { id: "x", kind: "expense", frequency: "monthly", start: "2030-01-01" },
		})
		await settle()
		held[0]?.settle(200, {
			ok: true,
			reads: {
				projection: DEMO.reads.projections["base"],
				fi: DEMO.reads.fi["base"],
				compare: DEMO.reads.compare,
				chance: DEMO.reads.chance["base"] ?? null,
			},
		})
		await settle(50)
		const body = page()
		expect(body).toContain("With your try")
		expect(body).toContain("Saved plan")
		expect(body.match(/chance\. Lasts to/g)).toHaveLength(2)
		expect(
			body.match(/aria-current="date"/g),
			"only the saved plan's table marks the viewing year",
		).toHaveLength(1)
	})
})
