import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The viewing date (web ADR 0033), slice 5: the month picker on Tax, the address it writes, the links that keep it,
// Today, the wrap at a phone's width, and the line a printed page opens with.

test("Tax opens on the month in ?at=, and a chosen year or month writes it", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await expect(page.locator("#viewing-month-select")).toHaveValue("06")
	await expect(page.locator("#viewing-year-select")).toHaveValue("2030")
	await expect(page.getByText("Tax for 2030", { exact: true })).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/viewing-date/tax-1280.png`, fullPage: true })

	await page.locator("#viewing-year-select").selectOption("2031")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(page.locator("#viewing-year-select")).toHaveValue("2031")

	await page.locator("#viewing-month-select").selectOption("03")
	await expect(page).toHaveURL(/[?&]at=2031-03/)
})

test("Today removes ?at=, and the address keeps a month typed outside the range", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2099-01", { theme: "light" })
	await expect(page.locator("#viewing-year-select")).toHaveValue("2053")
	await expect(page.locator("#viewing-month-select")).toHaveValue("12")
	await expect(page).toHaveURL(/[?&]at=2099-01/)

	const today = page
		.getByRole("group", { name: "Viewing date" })
		.getByRole("button", { name: "Today" })
	await today.click()
	await expect(page).not.toHaveURL(/[?&]at=/)
	await expect(page.getByRole("button", { name: "Today" })).toHaveCount(0)
	// The button that had the focus is gone, so the focus moves to the year select rather than to the page.
	await expect(page.locator("#viewing-year-select")).toBeFocused()
})

test("Tax reads the year ?at= names, and says where tax starts for a month before it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2025-03", { theme: "light" })
	await expect(page.getByText("Tax for 2026", { exact: true })).toBeVisible()
	await expect(
		page.getByText("Tax is projected from 2026, so this is 2026.", { exact: true }),
	).toBeVisible()
})

test("following the sidebar to Cash flow keeps ?at=", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await page
		.getByRole("navigation", { name: "Pages" })
		.getByRole("link", { name: "Cash flow" })
		.click()
	await expect(page).toHaveURL(/\/cash-flow\//)
	expect(page.url()).toContain("at=2030-06")
})

for (const theme of THEMES) {
	test(`at 360px the picker wraps under the title with no sideways scroll, in the ${theme} theme`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 800 })
		await openDemo(page, "/tax/?at=2030-06", { theme })
		await page.screenshot({
			path: `${SCREENSHOTS}/viewing-date/${theme}/tax-360.png`,
			fullPage: true,
		})
		const fit = await measureOverflow(page, true)
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		expect(fit.tables, "tables outside a scroll box").toEqual([])

		const boxes = await page.evaluate(() => {
			const title = document.querySelector("#page-title")?.getBoundingClientRect()
			const picker = document.querySelector("[data-viewing-date]")?.getBoundingClientRect()
			if (title === undefined || picker === undefined) return null
			return {
				titleBottom: title.bottom,
				pickerTop: picker.top,
				pickerRight: picker.right,
				width: window.innerWidth,
			}
		})
		expect(boxes, "the title and the picker").not.toBeNull()
		expect(boxes?.pickerTop, "the picker's top under the title").toBeGreaterThanOrEqual(
			(boxes?.titleBottom ?? 0) - 1,
		)
		expect(boxes?.pickerRight, "the picker's right edge").toBeLessThanOrEqual(
			(boxes?.width ?? 0) + 0.5,
		)
	})
}

test("a printed Tax or Cash flow page opens with Viewing Jun 2030, and a page that ignores the date does not", async ({
	page,
}) => {
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(page.locator("[data-print-header]")).toBeVisible()
	await expect(page.locator("[data-print-header]")).toContainText("Viewing Jun 2030")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()

	await page.emulateMedia({ media: "screen" })
	await openDemo(page, "/cash-flow/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2030")

	await page.emulateMedia({ media: "screen" })
	await openDemo(page, "/projection/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(heading).toBeVisible()
	await expect(heading).not.toContainText("Viewing")
})
