import { expect, type Page, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The Tax page keeps the tax year in view; every year now lives on the Plan's Tax tab (#1066). These checks open it
// at a phone and a desktop in both themes: the tab is selected, the yearly figures are there, no page scrolls sideways,
// and each table sits in the relative scroll box that keeps its screen-reader labels inside it (ADR 0026).

/** The names of tables that are not held in a relative scroll box. */
function unboxedTables(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		[...document.querySelectorAll("table")]
			.filter((table) => {
				for (let box = table.parentElement; box !== null; box = box.parentElement) {
					const style = getComputedStyle(box)
					if (
						style.position === "relative" &&
						(style.overflowX === "auto" || style.overflowX === "scroll")
					)
						return false
				}
				return true
			})
			.map((table) => table.querySelector("caption")?.textContent?.trim() ?? "table"),
	)
}

for (const width of [360, 1280] as const) {
	for (const theme of THEMES) {
		test(`the Plan's Tax tab shows every year at ${width}px in ${theme}`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/projection/?items=tax", { theme })

			const tab = page.getByRole("tab", { name: /^Tax/ })
			await expect(tab).toHaveAttribute("aria-selected", "true")
			// The strip scrolls sideways on a phone; the selected tab is brought into it.
			await expect(tab).toBeInViewport({ ratio: 0.9 })
			const table = page.getByRole("table").filter({ hasText: "Tax years, figures in THB" })
			await expect(table).toBeVisible()
			await expect(page.getByText("Due and owed by tax year", { exact: true })).toBeVisible()
			await expect(page.getByText("Taxable income by bracket", { exact: true })).toBeVisible()
			await expect(page.getByRole("link", { name: "This year's tax →" })).toBeVisible()

			expect(await unboxedTables(page), "tables outside a relative scroll box").toEqual([])
			const fit = await measureOverflow(page, true)
			expect(fit.tables, "tables outside a scroll box").toEqual([])
			expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
			await page.screenshot({
				path: `${SCREENSHOTS}/plan-tax-tab/${width}-${theme}.png`,
				fullPage: true,
			})
		})
	}
}

test("the Tax page links to every year and opens its notes at 360px", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })

	const link = page.getByRole("link", { name: "Tax across every year →" })
	await expect(link).toBeVisible()
	const href = await link.getAttribute("href")
	expect(href, "the link starts on the Plan's Tax tab").toMatch(/^\/projection\/\?items=tax/)
	expect(new URL(href ?? "", page.url()).searchParams.get("demo")).toBe("1")

	const tip = page.getByRole("button", { name: "About these tax figures" })
	await expect(tip).toBeVisible()
	await tip.click()
	await expect(page.locator("[data-info-tip-body]")).toContainText("Tax is applied")
	await expect(page.getByRole("table")).toHaveCount(0)
	await page.screenshot({ path: `${SCREENSHOTS}/tax-360-light.png`, fullPage: true })
})

test("a separate filing's Levy ids are on the Plan's Tax tab, one block per Return", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/projection/?scenario=separate&items=tax", { theme: "light" })
	await expect(page.getByRole("heading", { name: "You", exact: true })).toBeVisible()
	await expect(page.getByRole("heading", { name: "Your partner", exact: true })).toBeVisible()
	await expect(page.locator('[role="tabpanel"]')).toContainText("th-2026-pit@me")
	await expect(page.locator('[role="tabpanel"]')).toContainText("th-2026-pit@partner")
	expect(await unboxedTables(page), "tables outside a relative scroll box").toEqual([])
})
