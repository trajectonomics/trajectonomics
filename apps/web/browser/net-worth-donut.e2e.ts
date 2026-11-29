import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The donut (web ADR 0046): the viewing month's own composition, with a picture and a list that states every
// exact figure. A month with no account split keeps its figure in words instead.

for (const at of ["", "2025-06", "2030-03"]) {
	test(`the donut is drawn at ${at === "" ? "the As-of" : at}`, async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 })
		await openDemo(page, `/net-worth/${at === "" ? "" : `?at=${at}`}`, { theme: "light" })
		const donut = page.locator("[data-net-worth-donut]")
		await expect(donut).toBeVisible()
		await expect(page.locator("[data-net-worth-legend]")).toBeVisible()
		await expect(page.locator("[data-net-worth-total]")).toBeVisible()
	})
}

for (const width of [360, 1280]) {
	for (const theme of THEMES) {
		test(`the donut fits ${width}px in ${theme}`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/net-worth/", { theme })
			await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
			const fit = await measureOverflow(page, true)
			expect(fit.tables, "tables outside a scroll box").toEqual([])
			expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
			const box = await page.locator("[data-net-worth-donut]").boundingBox()
			expect(box?.width, "the donut's width").toBeLessThanOrEqual(width === 360 ? 184 : 220)
		})
	}
}

test("a month the plan ran out before draws no donut", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2053-06&scenario=retire-early", { theme: "light" })
	await expect(page.locator("[data-net-worth-donut]")).toHaveCount(0)
	await expect(page.getByText("The plan retire-early runs out on 1 Feb 2053.")).toBeVisible()
})

test("screenshots of the donut at today and at a future month", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/net-worth-donut/360-today.png`, fullPage: true })

	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/net-worth-donut/1280-today.png`, fullPage: true })

	await openDemo(page, "/net-worth/?at=2030-03", { theme: "light" })
	await expect(page.locator("[data-net-worth-donut]")).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/net-worth-donut/1280-2030-03.png`, fullPage: true })
})
