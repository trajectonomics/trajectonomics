import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS } from "./demo"
import {
	chooseViewing,
	openViewing,
	typeViewing,
	viewingInput,
	viewingOptions,
} from "./viewing-date"

// The viewing date (web ADR 0039): one searchable menu in the top bar. On Tax it picks a tax year; every other
// page picks a month. The checks below cover both modes, the address each writes, and the phone's width.

test("Tax picks a year: the closed label names it, and a typed month writes that year's last month", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Tax year 2030")
	await expect(page.getByText("Tax for 2030", { exact: true })).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/viewing-date/tax-1280.png`, fullPage: true })

	await typeViewing(page, "2031-06")
	await expect(page).toHaveURL(/[?&]at=2031-12/)
	await expect(viewingInput(page)).toHaveValue("Tax year 2031")

	await typeViewing(page, "2032-03")
	await expect(page).toHaveURL(/[?&]at=2032-12/)
})

test("a bare year picks that tax year, the As-of year removes ?at=, and an out-of-range year is kept", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Tax year 2026 · this year")
	await typeViewing(page, "2035")
	await expect(page).toHaveURL(/[?&]at=2035-12/)
	await expect(viewingInput(page)).toHaveValue("Tax year 2035")

	await openViewing(page)
	await expect(viewingOptions(page).first()).toHaveAttribute("aria-selected", "false")
	await expect(page.getByText("Tax for 2035", { exact: true })).toBeVisible()

	await openDemo(page, "/tax/?at=2099-01", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Tax year 2053")
	await expect(page).toHaveURL(/[?&]at=2099-01/)

	await chooseViewing(page, "This tax year")
	await expect(page).not.toHaveURL(/[?&]at=/)
	await expect(viewingInput(page)).toHaveValue("Tax year 2026 · this year")
	// The input keeps focus when a choice is picked, so a keyboard reader keeps their place.
	await expect(viewingInput(page)).toBeFocused()
})

test("the list offers tax years, and typing a past year writes that year's last month", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await openViewing(page)
	await expect(viewingOptions(page).filter({ hasText: "This tax year" })).toHaveCount(1)
	await expect(viewingOptions(page).filter({ hasText: "Tax year 2029" })).toHaveCount(1)
	await typeViewing(page, "2028")
	await expect(page).toHaveURL(/[?&]at=2028-12/)
	await expect(viewingInput(page)).toHaveValue("Tax year 2028")
})

test("Tax reads the year ?at= names, and says where tax starts for a month before it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2025-03", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Tax year 2026 · this year")
	await expect(page.getByText("Tax for 2026", { exact: true })).toBeVisible()
	await expect(
		page.getByText("Tax is projected from 2026, so this is 2026.", { exact: true }),
	).toBeVisible()
})

test("Net worth still shows months, and typing a month writes it unchanged", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2030-06", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Jun 2030")
	await openViewing(page)
	await expect(viewingOptions(page).filter({ hasText: "Tax year" })).toHaveCount(0)
	await typeViewing(page, "2031-06")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(viewingInput(page)).toHaveValue("Jun 2031")
})

test("following the sidebar from Tax to Cash flow keeps ?at=", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await page
		.getByRole("navigation", { name: "Pages" })
		.getByRole("link", { name: "Cash flow" })
		.click()
	await expect(page).toHaveURL(/\/cash-flow\//)
	expect(page.url()).toContain("at=2030-06")
})

test("a named Milestone in the menu jumps to the month it reached", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/", { theme: "light" })
	await chooseViewing(page, "Car paid off")
	await expect(page).toHaveURL(/[?&]at=2031-01/)
	await expect(viewingInput(page)).toHaveValue("Jan 2031")
})
