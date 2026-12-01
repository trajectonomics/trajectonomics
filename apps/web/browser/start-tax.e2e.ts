import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { saveToTax, type TaxPlan } from "./start-tax"

interface TaxRun {
	readonly asOf: string
	readonly taxYears: readonly {
		readonly from: string
		readonly partial: boolean
		readonly due: string
		readonly filer?: string
	}[]
}

function firstFull(run: TaxRun): readonly TaxRun["taxYears"][number][] {
	const full = run.taxYears.filter((year) => !year.partial && year.from >= run.asOf)
	const from = full.map((year) => year.from).sort()[0]
	return from === undefined ? [] : full.filter((year) => year.from === from)
}

// Step Tax on a real `traj` ledger (design H): a married couple with a child files separately, the 360 journey skips once.
for (const width of [360, 1280] as const) {
	test(`step Tax saves the tax and draws the CLI's figure at ${width}px`, async ({ page }) => {
		test.setTimeout(300_000)
		const { server, stop } = await startNoLedger("empty")
		try {
			const errors = await saveToTax(page, width, server.url)
			if (width === 360) {
				await page.getByRole("link", { name: "Skip for now" }).click()
				await expect(page).toHaveURL(/\/start\/stop\/$/, { timeout: 120_000 })
				const skipped = (await scratchTraj(server.traj, server.home, [
					"scenario",
					"show",
					"My plan",
				])) as TaxPlan
				expect(skipped.scenario.taxed ?? false).toBe(false)
				expect(skipped.scenario.tax ?? null).toBeNull()
				await page.getByRole("link", { name: "Back" }).click()
				await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })
			}
			await page.getByRole("button", { name: "Married", exact: true }).click()
			await page.getByRole("button", { name: /^Separately/ }).click()
			const chips = page.getByRole("button", { name: "Most employees: ฿10,500" })
			await chips.nth(0).click()
			await chips.nth(1).click()

			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/tax-filled.png`,
				fullPage: true,
			})
			if (width === 360) await expectNoSideScroll(page)

			await page.getByRole("button", { name: "Next: when you stop" }).click()
			await expect(page).toHaveURL(/\/start\/stop\/$/, { timeout: 120_000 })

			const shown = (await scratchTraj(server.traj, server.home, [
				"scenario",
				"show",
				"My plan",
			])) as TaxPlan
			expect(shown.scenario.tax?.filingStatus).toBe("married_separate")
			expect(shown.scenario.household?.married).toBe(true)
			expect(shown.scenario.tax?.returns?.["me"]?.socialSecurity).toBe(10500)
			expect(shown.scenario.tax?.returns?.["partner"]?.socialSecurity).toBe(10500)

			await page.getByRole("link", { name: "Back" }).click()
			await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })

			const run = (await scratchTraj(server.traj, server.home, [
				"projection",
				"run",
				"--scenario=My plan",
				"--as-of",
				"2026-11-30",
				"--horizon",
				"2053-12-31",
			])) as TaxRun
			const dues = firstFull(run).map((year) => year.due)
			expect([...dues].sort()).toEqual(["0.00", "475.00"])
			const figure =
				width === 360
					? page.locator("dialog [data-tax-figure]")
					: page.locator("aside [data-tax-figure]")
			if (width === 360) {
				await page.getByRole("button", { name: "Open the picture of your household" }).click()
			}
			await expect(figure).toContainText("Tax in 2027 · Ploy ฿475 · Ton no tax")
			await expect(figure.locator("[data-tax-legend]")).toContainText(
				"costs · allowances · taxable · tax",
			)
			const text = await figure.textContent()
			expect(text).toContain("no tax")
			expect(text).toContain("฿475")
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/tax-saved.png`,
				fullPage: true,
			})
			expect(errors).toEqual([])
		} finally {
			await stop()
		}
	})
}
