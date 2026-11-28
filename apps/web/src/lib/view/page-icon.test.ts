import { describe, expect, test } from "bun:test"
import { pageIcon } from "./page-icon"

describe("the page's icon", () => {
	test("draws the navigation's icon for a page and for a child page", () => {
		expect(pageIcon("/")).toBe("house")
		expect(pageIcon("/net-worth/")).toBe("wallet")
		expect(pageIcon("/chance/path/")).toBe("target")
		expect(pageIcon("/income/")).toBe("chart-line")
	})

	test("has no icon for a page the navigation does not list", () => {
		expect(pageIcon("/plans/new/")).toBeNull()
		expect(pageIcon("/nowhere/")).toBeNull()
	})
})
