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
	test("Tax picks a tax year whatever the span asks for", () => {
		expect(viewingModeOf("/tax/", "month")).toBe("tax-year")
		expect(viewingModeOf("/tax/", "year")).toBe("tax-year")
	})

	test("only Cash flow picks a Reporting year, and only when the span asks for one", () => {
		expect(viewingModeOf("/cash-flow/", "year")).toBe("year")
		expect(viewingModeOf("/cash-flow/", "month")).toBe("month")
		for (const path of ["/", "/net-worth/", "/optimize/withdrawals/"])
			expect(viewingModeOf(path, "year")).toBe("month")
		expect(viewingModeOf("/cash-flow", "year")).toBe("month")
		expect(viewingModeOf("", "year")).toBe("month")
	})
})
