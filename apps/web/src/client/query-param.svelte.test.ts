import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestNavigating, setTestUrl } from "../../scripts/svelte/app-stub"
import { setQueryParam } from "./query-param.svelte.js"

// The address, the recorded navigations and the in-flight navigation are shared by every test file in the
// process, so they are put back before and after this file's tests.
beforeEach(() => {
	navigations.length = 0
	setTestNavigating(null)
	setTestUrl("http://127.0.0.1/")
})
afterAll(() => {
	setTestNavigating(null)
	setTestUrl("http://127.0.0.1/")
})

describe("a query-parameter write during a navigation", () => {
	test("writes when no navigation is in flight", async () => {
		await setQueryParam("at", "2026-11")
		expect(navigations).toEqual(["/?at=2026-11"])
	})

	test("writes nothing when the person is leaving for another page", async () => {
		setTestNavigating("http://127.0.0.1/net-worth/?demo=1")
		await setQueryParam("at", "2026-11")
		expect(navigations).toEqual([])
	})

	test("writes when the navigation in flight stays on the same path", async () => {
		setTestNavigating("http://127.0.0.1/?demo=1")
		await setQueryParam("at", "2026-11")
		expect(navigations).toEqual(["/?at=2026-11"])
	})
})
