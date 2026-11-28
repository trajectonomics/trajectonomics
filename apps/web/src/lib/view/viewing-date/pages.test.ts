import { describe, expect, test } from "bun:test"
import { routeAt } from "../routes"
import { usesViewingDate, VIEWING_PAGES } from "./pages"

describe("the pages that use the viewing date", () => {
	test("names the pages whose slice wired the date, Cash flow, Net worth and Tax for now", () => {
		expect(VIEWING_PAGES).toEqual(["/cash-flow/", "/net-worth/", "/tax/"])
	})

	test("names route paths with their trailing slash, each one a route the Dashboard has", () => {
		for (const path of VIEWING_PAGES) {
			expect(routeAt(path)).toBeDefined()
		}
	})

	test("the Cash flow, Net worth and Tax pages use the viewing date", () => {
		expect(usesViewingDate("/cash-flow/")).toBe(true)
		expect(usesViewingDate("/net-worth/")).toBe(true)
		expect(usesViewingDate("/tax/")).toBe(true)
	})

	test("an unnamed path, or one without the trailing slash, does not use the viewing date", () => {
		expect(usesViewingDate("")).toBe(false)
		expect(usesViewingDate("/nowhere/")).toBe(false)
		expect(usesViewingDate("/nowhere")).toBe(false)
		expect(usesViewingDate("/tax")).toBe(false)
		expect(usesViewingDate("/cash-flow")).toBe(false)
		expect(usesViewingDate("/net-worth")).toBe(false)
	})
})
