import { expect, test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { focusPointProblems } from "./focus-point"
import { typeViewing } from "./viewing-date"
import { waterfallLabelProblems } from "./waterfall-labels"

// The Reporting year on Cash flow (web ADR 0036, slices 3b and 10a): the page reads the span that holds the month
// in ?at=, set in the top bar's searchable menu, and Year | Month in ?cash= chooses how long it is.

/** A4 landscape with 12mm margins: the paper's content width, in CSS px. */
const PRINT_PX = Math.floor(((297 - 2 * 12) / 25.4) * 96)

test("Cash flow reads the Reporting year that holds ?at=, and a chosen year moves it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2030-06", { theme: "light" })
	await expect(page.getByText("1 Jan 2030 to 31 Dec 2030.")).toBeVisible()

	await typeViewing(page, "2031-06")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(page.getByText("1 Jan 2031 to 31 Dec 2031.")).toBeVisible()
})

test("Month view reads the viewing month from the Snapshot, with the skip", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?cash=month", { theme: "light" })
	const heading = page.locator("[data-focus-heading]")
	await expect(heading).toContainText("Where does your money go in Nov 2026?")
	await expect(heading).toContainText("24.5k THB left over.")
	await expect(
		page.getByText("Oct 2026 has one day left in the plan, so this is Nov 2026."),
	).toBeVisible()
	await expect(page.getByText("1 Nov 2026 to 30 Nov 2026.")).toBeVisible()
	await expect(page.locator("[data-month-strip]")).toBeVisible()
	expect(await page.evaluate(focusPointProblems), "one focus point").toEqual([])
})

test("Month view on the loopback Demo says its figures hold the first year's months only", async ({
	page,
}) => {
	await openDemo(page, "/cash-flow/?cash=month&at=2030-06", { theme: "light" })
	await expect(
		page.getByText(
			"The demo holds the months of the first year only. Open your own plan to read another year.",
		),
	).toBeVisible()
	await expect(page.getByText("Reading the year that holds Jun 2030…")).toHaveCount(0)
	await expect(page.locator("[data-breakdown-retry]")).toHaveCount(0)
	await expect(page.locator("[data-month-strip]")).toHaveCount(0)
})

test("a stored year start is ignored on the Demo, with a note", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await page.addInitScript(() => localStorage.setItem("traj.yearStart", "4"))
	await openDemo(page, "/cash-flow/", { theme: "light" })
	await expect(page.getByText("The demo shows years from January.")).toBeVisible()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in 2026?",
	)
})

test("the Year / Month control keeps the view in the address", async ({ page }) => {
	await openDemo(page, "/cash-flow/?cash=month", { theme: "light" })
	const control = page.locator('fieldset:has(input[name="cash"])')
	await expect(page.getByRole("radio", { name: "Month" })).toBeChecked()

	// The radios are screen-reader-only: a person clicks the words in their labels.
	await control.getByText("Year", { exact: true }).click()
	await expect(page).toHaveURL((url) => !url.searchParams.has("cash"))
	await expect(page.getByRole("radio", { name: "Year" })).toBeChecked()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in 2026?",
	)

	await control.getByText("Month", { exact: true }).click()
	await expect(page).toHaveURL(/[?&]cash=month/)
	await expect(page.getByRole("radio", { name: "Month" })).toBeChecked()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in Nov 2026?",
	)
})

for (const theme of THEMES) {
	test(`Month view stays 360px wide in the ${theme} theme`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 })
		await openDemo(page, "/cash-flow/?cash=month", { theme })
		const fit = await measureOverflow(page, true)
		expect(fit.tables, "tables outside a scroll box").toEqual([])
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
	})
}

test("the waterfall keeps its labels apart and inside its box at both widths in both themes", async ({
	page,
}) => {
	for (const width of [360, 1280]) {
		for (const theme of THEMES) {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/cash-flow/", { theme })
			const problems = await waterfallLabelProblems(page)
			expect(problems, `${width}px in ${theme}`).toEqual([])
		}
	}
})

test("Month view prints within the paper and hides the control", async ({ page }) => {
	await openDemo(page, "/cash-flow/?cash=month", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await page.setViewportSize({ width: PRINT_PX, height: 800 })
	const fit = await measureOverflow(page, false)
	expect(fit.tables, "tables wider than the paper").toEqual([])
	expect(fit.scrollWidth, "the printed width").toBeLessThanOrEqual(fit.innerWidth)
	await expect(page.getByText("1 Nov 2026 to 30 Nov 2026.")).toBeVisible()
	await expect(page.locator('fieldset:has(input[name="cash"])')).toBeHidden()
})
