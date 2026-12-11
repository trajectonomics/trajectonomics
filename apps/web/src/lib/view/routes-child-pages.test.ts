import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { FULL_PAGE_PATHS, navPath, pageTitle, routeAt } from "./routes"

const ROUTES_DIR = join(import.meta.dir, "../../routes")

describe("a page opened from a page in the navigation", () => {
	test("stands under its parent, and is titled by its own heading", () => {
		expect(navPath("/chance/path/")).toBe("/chance/")
		expect(navPath("/chance/")).toBe("/chance/")
		expect(routeAt("/chance/path/")).toBeUndefined()
		expect(pageTitle("/chance/path/")).toBe("One future")
		const source = readFileSync(join(ROUTES_DIR, "chance/path/+page.svelte"), "utf8")
		expect(source).not.toContain("<title")
	})

	test("marks the entry its parent page has, though it is not in the navigation", () => {
		for (const path of [
			"/income/",
			"/expenses/",
			"/assets-and-debts/",
			"/fi/",
			"/projection/years/",
			"/household/",
		]) {
			expect(navPath(path)).toBe("/projection/")
		}
		expect(navPath("/routing/")).toBe("/cash-flow/")
		// The Tax allowances page left the navigation: Tax, which links to it, stays marked.
		expect(navPath("/optimize/allowances/")).toBe("/tax/")
		expect(routeAt(navPath("/income/"))?.label).toBe("Plan")
	})

	test("keeps its own title, so the Plan page's label is not printed on it", () => {
		expect(pageTitle("/income/")).toBe("Income")
		expect(pageTitle("/expenses/")).toBe("Expenses")
		expect(pageTitle("/assets-and-debts/")).toBe("Assets and debts")
		expect(pageTitle("/fi/")).toBe("When you can stop")
		expect(pageTitle("/projection/years/")).toBe("Year by year")
		expect(pageTitle("/household/")).toBe("Household")
		expect(pageTitle("/routing/")).toBe("Where money goes")
		expect(pageTitle("/plans/")).toBe("Plans")
		expect(pageTitle("/plans/new/")).toBe("New plan")
		expect(pageTitle("/optimize/allowances/")).toBe("Tax allowances")
		expect(pageTitle("/projection/")).toBe("Plan")
	})
})

describe("the first run's screens", () => {
	test("are titled, and draw full page without the shell", () => {
		const titles: Readonly<Record<string, string>> = {
			"/start/": "Welcome",
			"/start/you/": "You",
			"/start/work/": "Work",
			"/start/spending/": "Spending",
			"/start/have/": "Have & owe",
			"/start/tax/": "Tax",
			"/start/stop/": "Stop",
			"/start/life/": "Your life",
		}
		for (const [path, title] of Object.entries(titles)) {
			expect(pageTitle(path), path).toBe(title)
			expect(FULL_PAGE_PATHS(path), path).toBe(true)
		}
		for (const path of ["/", "/net-worth/", "/startx/"]) {
			expect(FULL_PAGE_PATHS(path), path).toBe(false)
		}
	})
})
