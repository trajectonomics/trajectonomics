import { describe, expect, test } from "bun:test"
import { MASCOT_POSES } from "./mascot"
import { pageMascot } from "./page-mascot"
import { ROUTES } from "./routes"

/** The pages that are routable but not listed in the navigation, from OTHER_TITLES. */
const OTHER_PATHS = [
	"/plans/",
	"/plans/new/",
	"/income/",
	"/expenses/",
	"/assets-and-debts/",
	"/fi/",
	"/projection/years/",
	"/household/",
	"/routing/",
	"/chance/path/",
	"/optimize/allowances/",
	"/start/",
	"/start/you/",
	"/start/life/",
]

describe("the page's mascot", () => {
	test("gives every page a pose the brand ships, but Home and Health none", () => {
		for (const path of [...ROUTES.map((route) => route.path), ...OTHER_PATHS]) {
			const pose = pageMascot(path)
			if (path === "/" || path === "/health/" || path === "/start/") {
				expect(pose, path).toBeNull()
			} else if (pose === null) {
				throw new Error(`${path} has no mascot`)
			} else {
				expect(Object.keys(MASCOT_POSES), path).toContain(pose)
			}
		}
	})

	test("gives a child page its parent's pose when it has none of its own", () => {
		expect(pageMascot("/fi/")).toBe("think")
		expect(pageMascot("/routing/")).toBe("open")
		expect(pageMascot("/chance/path/")).toBe("think")
	})

	test("falls back to peek for a page with no pose", () => {
		expect(pageMascot("/nowhere/")).toBe("peek")
	})
})
