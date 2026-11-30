import { expect, type Page, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { skipMaskingCheck } from "./masking"

// The Tax page opens on a stepped marginal-rate chart: income on x, each bracket's rate as a step,
// shaded to the income inside it. The facts and the exact table sit beside it and under it.

const WIDTHS = [360, 1280] as const

async function fits(page: Page): Promise<void> {
	const fit = await measureOverflow(page, true)
	expect(fit.tables, "tables outside a scroll box").toEqual([])
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
}

/** Every label of the chart whose box leaves the plot's horizontal span, in the pixels the browser drew. */
function measureLabels(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const chart = document.querySelector("[data-tax-rate-steps]")
		if (chart === null) return ["no stepped rate chart is drawn"]
		const plot = chart.querySelector("[data-rate-plot]")
		if (plot === null) return ["no rate plot is drawn"]
		const span = plot.getBoundingClientRect()
		const labels = [...chart.querySelectorAll<HTMLElement>("[data-rate-label], [data-rate-edge]")]
		return labels.flatMap((label) => {
			const box = label.getBoundingClientRect()
			const said = `"${label.textContent ?? ""}" from ${box.left.toFixed(1)} to ${box.right.toFixed(1)}`
			return box.left >= span.left - 0.5 && box.right <= span.right + 0.5
				? []
				: [`${said} leaves the plot ${span.left.toFixed(1)} to ${span.right.toFixed(1)}`]
		})
	})
}

for (const width of WIDTHS) {
	for (const theme of THEMES) {
		test(`the Tax rate steps and their facts open at ${width}px in the ${theme} theme`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/tax/", { theme })
			const chart = page.locator("[data-tax-rate-steps]")
			await expect(chart).toBeVisible()
			await expect(chart.locator("[data-rate-step]")).toHaveCount(5)
			await expect(chart).toContainText("Top rate 35%")
			const facts = page.locator("[data-tax-rate-facts]")
			await expect(facts).toContainText("Your rate 20%")
			await expect(facts).toContainText("9.16% of income paid in tax")
			await expect(facts).toContainText("80k")
			await expect(facts).toContainText("more before 25%")
			await expect(page.getByText("Taxed at each rate")).toHaveCount(1)
			await expect(page.getByText("What this rate means")).toHaveCount(0)
			await expect(page.getByText("What this share means")).toHaveCount(0)
			// The primary action leads to a page the MVP hides; the steps and their facts still open.
			if (ONE_PLAN_MVP) await expect(page.locator("[data-primary-action]")).toHaveCount(0)
			else await expect(page.locator("[data-primary-action]")).toHaveText("Save up to 91.7k →")
			await page.screenshot({
				path: `${SCREENSHOTS}/tax-rate-steps/${width}/${theme}.png`,
				fullPage: true,
			})
			await fits(page)
			expect(await measureLabels(page), "labels outside the plot").toEqual([])
		})
	}
}

for (const width of WIDTHS) {
	test(`the Tax rate steps show no figure with Hide amounts on at ${width}px`, async ({ page }) => {
		skipMaskingCheck()
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/tax/", { theme: "light", hideAmounts: true })
		const focus = page.locator("[data-focus-section]")
		const text = (await focus.textContent()) ?? ""
		expect(text).toContain("•••••")
		for (const figure of ["99k", "91.7k", "150k", "170k", "5M"]) {
			expect(text, `the figure ${figure}`).not.toContain(figure)
		}
		await expect(page.locator("[data-primary-action]")).toHaveText("Save up to ••••• →")
		await fits(page)
	})
}

test("the Tax rate steps follow the Return chosen by ?return=", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/tax/?scenario=separate", { theme: "light" })
	await expect(page.getByRole("radio", { name: "You", exact: true })).toBeChecked()
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("Your rate 20%")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("8.33%")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("125k")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("more before 25%")
	await expect(page.locator("[data-rate-step]")).toHaveCount(5)
	await fits(page)
	await page
		.getByRole("group", { name: "Return" })
		.getByText("Your partner", { exact: true })
		.click()
	await expect(page.getByRole("radio", { name: "Your partner" })).toBeChecked()
	await expect(page.locator("[data-focus-heading]")).toContainText("4.6k THB")
	await expect(page.locator("[data-rate-step]")).toHaveCount(2)
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("Your rate 5%")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("0.91%")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("58k")
	await expect(page.locator("[data-tax-rate-facts]")).toContainText("more before 10%")
	await fits(page)
})
