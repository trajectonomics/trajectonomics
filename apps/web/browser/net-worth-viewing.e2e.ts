import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The viewing date (web ADRs 0033 and 0039): the Net worth page answers for the month in ?at=, at a past month with
// its Read's composition, at a future month with the plan-year end's Accounts (ADR 0038), and the month in a
// printed page's header.

test("Net worth at a past month shows its figure and composition, and marks its month-end row", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "light" })
	await expect(page.locator("[data-focus-answer]")).toContainText("462k")
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await expect(page.getByRole("heading", { name: "You own" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "You owe" })).toBeVisible()
	await expect(page.getByText("Month end, 30 Jun 2025")).toBeVisible()
	await expect(page.getByRole("heading", { name: "Every account" })).toBeVisible()
	await expect(
		page.locator('section[aria-labelledby="accounts-title"]').getByRole("cell", { name: "Fund" }),
	).toBeVisible()
	await expect(page.locator('tr[aria-current="date"]')).toContainText("30 Jun 2025")
	await expect(page.locator('tr[aria-current="date"]')).toContainText("Viewing")
})

test("Net worth at a future month shows its plan-year end's assets and debts", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2030-07", { theme: "light" })
	await expect(page.locator("[data-focus-answer]")).toContainText("3.64M")
	await expect(page.locator("[data-focus-heading]")).toContainText("3.44M THB on 31 Jul 2030")
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await expect(page.getByText("Your plan at 31 Oct 2030, its year end")).toBeVisible()
	await expect(
		page.getByText(
			"Your accounts at 31 Oct 2030, the end of the plan year that holds Jul 2030, in the plan base.",
		),
	).toBeVisible()
	await expect(page.getByRole("heading", { name: "Assets", exact: true })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Debts", exact: true })).toBeVisible()
	await expect(page.getByText("condo-loan", { exact: true }).first()).toBeVisible()
	await expect(page.getByText("863,179.20").last()).toBeVisible()
	await expect(page.getByText("This plan states no account split for Jul 2030.")).toHaveCount(0)
	await expect(page.getByRole("heading", { name: "You own" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Every account" })).toHaveCount(0)
})

test("a past month fits a 360px phone in the dark theme", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "dark" })
	await expect(page.locator("[data-focus-answer]")).toContainText("462k")
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await expect(page.locator('tr[aria-current="date"]')).toBeVisible()
	const fit = await measureOverflow(page, true)
	expect(fit.tables, "tables outside a scroll box").toEqual([])
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
})

test("a printed past month keeps the marked row, in a bold weight", async ({ page }) => {
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	const row = page.locator('tr[aria-current="date"]')
	await expect(row).toBeVisible()
	await expect(row).toContainText("30 Jun 2025")
	const weight = await row.evaluate((element) => getComputedStyle(element).fontWeight)
	expect(Number(weight), "the marked row's weight on paper").toBeGreaterThanOrEqual(600)
})

test("a printed Net worth page opens with Viewing Jun 2030", async ({ page }) => {
	await openDemo(page, "/net-worth/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2030")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()
})
