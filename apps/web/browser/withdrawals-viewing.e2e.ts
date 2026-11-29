import { expect, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"
import { openViewing, typeViewing, viewingInput } from "./viewing-date"

// The viewing date on Withdrawals (web ADRs 0033 and 0039): the focus and the marked table row read the Rule year
// that holds the month, the top bar's menu shows it, and a printed page names it.
test("the viewing date picks the Rule year, marks it and prints it", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/?at=2051-06", { theme: "light" })

	await expect(page.locator("[data-focus-heading]")).toContainText(
		"What could you spend in retirement? 888k THB. From Jun 2051, 4.39% of your savings.",
	)
	await expect(viewingInput(page)).toHaveValue("Jun 2051")

	// The table states each Rule year, and the month's own row is the one marked.
	const marked = page.locator('tr[aria-current="date"]')
	await expect(marked).toHaveCount(1)
	await expect(marked).toContainText("1 Jun 2051")
	await openViewing(page)
	await expect(
		page.locator('[data-viewing-date] [role="option"]').filter({ hasText: "Today" }),
	).toHaveCount(1)

	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2051")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()
	await expect(marked).toBeVisible()
})

test("a month picked on the page is written into the address", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/", { theme: "light" })
	await typeViewing(page, "2051-10")
	await expect(page).toHaveURL(/[?&]at=2051-10/)
	await typeViewing(page, "2051-03")
	await expect(page).toHaveURL(/[?&]at=2051-03/)
	await expect(page.locator("[data-focus-heading]")).toContainText("From Jun 2050")
})

test("the last Rule year keeps its marked border, and the month sits under its column", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/?at=2053-12", { theme: "light" })
	const row = page.locator('tr[aria-current="date"]')
	await expect(row).toContainText("1 Jun 2053")
	const border = await row.evaluate((element) => getComputedStyle(element).borderLeftWidth)
	expect(border, "the marked last row's left border").toBe("4px")

	const bar = page.locator('[data-active-rule-year="3"]')
	const tick = page.locator('[data-rule-year-tick="3"]')
	await expect(bar).toHaveCount(1)
	await expect(tick).toHaveText("Jun 2053")
	const [barBox, tickBox] = [await bar.boundingBox(), await tick.boundingBox()]
	expect(barBox).not.toBeNull()
	expect(tickBox).not.toBeNull()
	const center = (tickBox?.x ?? 0) + (tickBox?.width ?? 0) / 2
	expect(center, "the tick's centre inside the accented column").toBeGreaterThanOrEqual(
		barBox?.x ?? 0,
	)
	expect(center).toBeLessThanOrEqual((barBox?.x ?? 0) + (barBox?.width ?? 0))
})

/** Serves the Demo snapshot with the base plan's spending rule given `extra` earlier Rule years, a year apart. */
async function serveManyYears(page: Page, extra: number): Promise<void> {
	await page.route("**/demo/snapshot.json", async (route) => {
		const response = await route.fetch()
		const snapshot = await response.json()
		const table = snapshot.reads.projections.base.data.tables.find(
			(one: { name: string }) => one.name === "spendingRules",
		)
		const first = table.rows[0]
		const year = Number(first.date.slice(0, 4))
		const earlier = Array.from({ length: extra }, (_, index) => ({
			...first,
			date: `${year - extra + index}${first.date.slice(4)}`,
		}))
		table.rows = [...earlier, ...table.rows]
		table.count = table.rows.length
		await route.fulfill({ response, json: snapshot })
	})
}

test("with thirty Rule years the last year's label stays inside the page at 360px and in print", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await serveManyYears(page, 26)
	await openDemo(page, "/optimize/withdrawals/?at=2053-12", { theme: "light" })
	const tick = page.locator("[data-rule-year-tick]")
	await expect(tick).toHaveText("Jun 2053")
	expect((await measureOverflow(page, false)).scrollWidth).toBeLessThanOrEqual(360)
	expect(
		((await tick.boundingBox())?.x ?? 0) + ((await tick.boundingBox())?.width ?? 0),
	).toBeLessThanOrEqual(360)

	await openDemo(page, "/optimize/withdrawals/?at=2051-06", { theme: "light" })
	await expect(tick).toHaveText("Jun 2051")
	expect((await measureOverflow(page, false)).scrollWidth).toBeLessThanOrEqual(360)

	await page.setViewportSize({ width: 1032, height: 800 })
	await page.emulateMedia({ media: "print" })
	expect((await measureOverflow(page, false)).scrollWidth).toBeLessThanOrEqual(1032)
})
