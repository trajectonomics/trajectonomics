import { describe, expect, test } from "bun:test"
import { routeAt } from "../routes"
import { usesViewingDate, VIEWING_PAGES, viewingModeOf } from "./pages"

describe("the pages that use the viewing date", () => {
	test("names every page ADR 0033 wires: the Overview, Cash flow, Net worth, Withdrawals and Tax", () => {
		expect(VIEWING_PAGES).toEqual([
			"/",
			"/cash-flow/",
			"/net-worth/",
			"/optimize/withdrawals/",
			"/tax/",
		])
	})

	test("names route paths with their trailing slash, each one a route the Dashboard has", () => {
		for (const path of VIEWING_PAGES) {
			expect(routeAt(path)).toBeDefined()
		}
	})

	test("the Overview, Cash flow, Net worth, Withdrawals and Tax pages use the viewing date", () => {
		for (const path of ["/", "/cash-flow/", "/net-worth/", "/optimize/withdrawals/", "/tax/"]) {
			expect(usesViewingDate(path)).toBe(true)
		}
	})

	test("an unnamed path, or one without the trailing slash, does not use the viewing date", () => {
		expect(usesViewingDate("")).toBe(false)
		expect(usesViewingDate("/nowhere/")).toBe(false)
		expect(usesViewingDate("/nowhere")).toBe(false)
		expect(usesViewingDate("/tax")).toBe(false)
		expect(usesViewingDate("/cash-flow")).toBe(false)
		expect(usesViewingDate("/net-worth")).toBe(false)
		expect(usesViewingDate("/optimize/withdrawals")).toBe(false)
	})
})

describe("the mode of the viewing menu", () => {
	test("only Tax picks a tax year, and every other page picks a month", () => {
		expect(viewingModeOf("/tax/")).toBe("tax-year")
		for (const path of ["/", "/cash-flow/", "/net-worth/", "/optimize/withdrawals/"])
			expect(viewingModeOf(path)).toBe("month")
		expect(viewingModeOf("/tax")).toBe("month")
		expect(viewingModeOf("")).toBe("month")
	})
})
