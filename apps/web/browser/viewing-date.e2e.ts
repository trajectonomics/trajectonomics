import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { chooseViewing, openViewing, typeViewing, viewingInput } from "./viewing-date"

// The viewing date (web ADR 0039): one searchable menu in the top bar, the address it writes, the links that keep
// it, Today, and the line a printed page opens with.

test("Tax opens on the month in ?at=, and a typed month writes it", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Jun 2030")
	await expect(page.getByText("Tax for 2030", { exact: true })).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/viewing-date/tax-1280.png`, fullPage: true })

	await typeViewing(page, "2031-06")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(viewingInput(page)).toHaveValue("Jun 2031")

	await typeViewing(page, "2031-03")
	await expect(page).toHaveURL(/[?&]at=2031-03/)
})

test("a bare year writes January, Today removes ?at=, and a typed year outside the range is kept", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await typeViewing(page, "2035")
	await expect(page).toHaveURL(/[?&]at=2035-01/)
	await expect(viewingInput(page)).toHaveValue("Jan 2035")

	await openViewing(page)
	await expect(page.locator('[data-viewing-date] [role="option"]').first()).toHaveAttribute(
		"aria-selected",
		"false",
	)
	await expect(page.getByText("Tax for 2035", { exact: true })).toBeVisible()

	await openDemo(page, "/tax/?at=2099-01", { theme: "light" })
	await expect(viewingInput(page)).toHaveValue("Dec 2053")
	await expect(page).toHaveURL(/[?&]at=2099-01/)

	await chooseViewing(page, "Today")
	await expect(page).not.toHaveURL(/[?&]at=/)
	await expect(viewingInput(page)).toHaveValue("Oct 2026 · today")
	// The input keeps focus when a choice is picked, so a keyboard reader keeps their place.
	await expect(viewingInput(page)).toBeFocused()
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

test("a named Milestone in the menu jumps to the month it reached", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await chooseViewing(page, "Car paid off")
	await expect(page).toHaveURL(/[?&]at=2031-01/)
	await expect(viewingInput(page)).toHaveValue("Jan 2031")
})

for (const theme of THEMES) {
	test(`at 360px the top bar's menu fits with no sideways scroll, in the ${theme} theme`, async ({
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

		const box = await page.evaluate(() => {
			const menu = document.querySelector("[data-viewing-date]")?.getBoundingClientRect()
			const bar = document.querySelector("header")?.getBoundingClientRect()
			return menu === undefined || bar === undefined
				? null
				: { menuRight: menu.right, barRight: bar.right, width: window.innerWidth }
		})
		expect(box, "the menu in the top bar").not.toBeNull()
		expect(box?.menuRight, "the menu's right edge").toBeLessThanOrEqual((box?.width ?? 0) + 0.5)
		expect(box?.barRight, "the top bar's right edge").toBeLessThanOrEqual((box?.width ?? 0) + 0.5)
	})
}
