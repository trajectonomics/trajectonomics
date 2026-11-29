import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { measureOverflow } from "./fit"
import { skipMaskingCheck } from "./masking"
import { loopback, open } from "./pnl-month-loopback"

// The Net worth card reads the viewing month on demand (web ADR 0042). These checks serve the Demo as the
// loopback Snapshot and answer its one `/reread` with the Demo's own generated month file, so the figures are
// the CLI's. Nothing writes: the session and the read are answered here.
test("the As-of month's card says it is to date", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page)
	await open(page, "/net-worth/")
	await expect(page.getByRole("heading", { name: "P&L, Oct 2026 to date" })).toBeVisible()
	await expect(page.getByText("Income less expenses")).toBeVisible()
})

for (const width of [360, 1280] as const) {
	test(`a past month's card shows its title and a figure at ${width}px, with no sideways scroll`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 800 })
		await loopback(page)
		await open(page, "/net-worth/?at=2025-06")
		const card = page.locator('section[data-card="P&L, Jun 2025"]')
		await expect(card).toBeVisible()
		await expect(card.getByText("Income less expenses")).toBeVisible()
		await expect(card).toContainText(/\d[\d,]*\.\d{2}/)
		const fit = await measureOverflow(page, true)
		expect(fit.tables, "tables outside a scroll box").toEqual([])
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		if (width === 360) {
			await card.screenshot({ path: `${SCREENSHOTS}/net-worth-pnl-month/360/past.png` })
		}
	})
}

test("a future month's card shows the note and no figures", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await loopback(page)
	await open(page, "/net-worth/?at=2030-07")
	const card = page.locator('section[data-card="P&L, Jul 2030"]')
	await expect(card).toBeVisible()
	await expect(card).toContainText("No ledger figures for a future month.")
	await expect(card.getByText("Income less expenses")).toHaveCount(0)
})

test("Hide amounts masks the figures in the month's card", async ({ page }) => {
	skipMaskingCheck()
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page, undefined, true)
	await open(page, "/net-worth/?at=2025-06")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toContainText("•••••")
	await expect(card).not.toContainText(/\d[\d,]*\.\d{2}/)
})
