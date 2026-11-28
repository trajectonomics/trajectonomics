import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The viewing date (web ADR 0033), slice 7: the Net worth page answers for the month in ?at=, at a past month with
// its Read's composition, at a future month with the monthly row alone, and the month in a printed page's header.

test("Net worth at a past month shows its figure and composition, and marks its month-end row", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "light" })
	await expect(page.locator("[data-focus-answer]")).toContainText("462k")
	await expect(page.getByRole("heading", { name: "Assets and liabilities" })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Every account" })).toBeVisible()
	await expect(page.getByRole("cell", { name: "Fund" })).toBeVisible()
	await expect(page.locator('tr[aria-current="date"]')).toContainText("30 Jun 2025")
	await expect(page.locator('tr[aria-current="date"]')).toContainText("Viewing")
})

test("Net worth at a future month shows the figure alone and says accounts reach only to today", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2030-06", { theme: "light" })
	await expect(page.locator("[data-focus-answer]")).toContainText("3.38M")
	await expect(page.getByText("Accounts are shown up to today.")).toBeVisible()
	await expect(page.getByRole("heading", { name: "Assets and liabilities" })).toHaveCount(0)
	await expect(page.getByRole("heading", { name: "Every account" })).toHaveCount(0)
})

test("a past month fits a 360px phone in the dark theme", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "dark" })
	await expect(page.locator("[data-focus-answer]")).toContainText("462k")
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

test("the latest month-end, the table's last row, keeps its marked border", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })
	const row = page.locator('tr[aria-current="date"]')
	await expect(row).toContainText("31 Oct 2026")
	const border = await row.evaluate((element) => getComputedStyle(element).borderLeftWidth)
	expect(border, "the marked last row's left border").toBe("4px")
})

test("a printed Net worth page opens with Viewing Jun 2030", async ({ page }) => {
	await openDemo(page, "/net-worth/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2030")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()
})
