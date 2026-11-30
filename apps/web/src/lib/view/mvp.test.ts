import { describe, expect, test } from "bun:test"
import { hiddenByMvp, MVP_HIDDEN_PATHS, ONE_PLAN_MVP } from "./mvp"
import { FULL_NAV_GROUPS, NAV_GROUPS } from "./routes"

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

describe("the one-plan MVP", () => {
	mvpOnly("is on, so every marked gate is active", () => {
		expect(ONE_PLAN_MVP).toBe(true)
	})

	mvpOnly("the navigation is seven pages and the closed Settings group, in that order", () => {
		expect(
			NAV_GROUPS.map((group) => [group.heading, group.routes.map((route) => route.path)]),
		).toEqual([
			[
				null,
				["/", "/check-in/", "/net-worth/", "/projection/", "/milestones/", "/cash-flow/", "/tax/"],
			],
			["Settings", ["/settings/tax/", "/settings/assumptions/", "/settings/display/"]],
		])
		const settings = NAV_GROUPS[1]
		if (settings?.heading !== "Settings") throw new Error("the Settings group is second")
		expect(settings.collapsible).toBe(true)
		expect(settings.defaultOpen).toBe(false)
	})

	test("the short list reuses the full navigation's route objects", () => {
		const full = FULL_NAV_GROUPS.flatMap((group) => group.routes)
		for (const group of NAV_GROUPS) {
			for (const route of group.routes) expect(full.some((one) => one === route)).toBe(true)
		}
	})

	test("hides exactly the ten paths, each with its trailing slash", () => {
		expect(MVP_HIDDEN_PATHS).toEqual([
			"/compare/",
			"/reports/",
			"/chance/",
			"/chance/path/",
			"/optimize/withdrawals/",
			"/estate/",
			"/optimize/allowances/",
			"/ledger/",
			"/health/",
			"/plans/",
		])
		for (const path of MVP_HIDDEN_PATHS) expect(hiddenByMvp(path)).toBe(true)
		for (const path of ["/plans/new/", "/projection/", "/tax/", "/", "/tax/?demo=1"])
			expect(hiddenByMvp(path)).toBe(false)
	})
})
