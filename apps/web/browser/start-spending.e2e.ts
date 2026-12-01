import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { fillYou, type Shown } from "./start-you"

// Step Spending on a real `traj` ledger (design): a couple saved at You and Work fills three categories, the child's
// cost and a yearly row; Next saves the plan, and `scenario show` holds the costs, Owners and the child's end.
for (const width of [360, 1280] as const) {
	test(`step Spending saves the costs and opens Have & owe at ${width}px`, async ({ page }) => {
		test.setTimeout(300_000)
		const { server, stop } = await startNoLedger("empty")
		try {
			const errors = await fillYou(page, width, server.url)
			await page.getByRole("button", { name: "Next: work" }).click()
			await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
			await page
				.locator('[aria-labelledby="work-me-work"]')
				.getByRole("button", { name: "Teacher", exact: true })
				.click()
			await page.locator("#work-in-1-amount").fill("30000")
			await page
				.locator('[aria-labelledby="work-partner-work"]')
				.getByRole("button", { name: "Engineer or IT", exact: true })
				.click()
			await page.locator("#work-in-2-amount").fill("40000")
			await page.getByRole("button", { name: "Next: spending" }).click()
			await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
			await expect(
				page.getByRole("heading", { name: "What does life cost each month?" }),
			).toBeVisible()

			await page.locator("#spend-cat-0-amount").fill("15000")
			await page.locator("#spend-cat-0-owner").selectOption("me")
			await page.locator("#spend-cat-1-amount").fill("8000")
			await page.locator("#spend-cat-2-amount").fill("3000")
			await page.locator("#spend-cat-2-owner").selectOption("partner")
			await page.locator("#spend-dep-dep-1-amount").fill("5000")
			const untilAge = width === 360 ? "25" : "22"
			await page.locator("#spend-dep-dep-1-age").selectOption(untilAge)
			await page.getByRole("button", { name: "+ Something else" }).click()
			await page.locator("#spend-out-7-label").fill("Insurance")
			await page.locator("#spend-out-7-amount").fill("12000")
			await page.locator("#spend-out-7-frequency").selectOption("annual")

			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/spending-filled.png`,
				fullPage: true,
			})
			if (width === 360) await expectNoSideScroll(page)

			await page.getByRole("button", { name: "Next: what you have" }).click()
			await expect(page).toHaveURL(/\/start\/have\/$/, { timeout: 120_000 })
			await expect(
				page.getByRole("heading", { name: "What do you have, and what do you owe?" }),
			).toBeVisible()

			const shown = (await scratchTraj(server.traj, server.home, [
				"scenario",
				"show",
				"My plan",
			])) as Shown
			const flows = shown.scenario.document?.flows ?? []
			expect(flows.map((flow) => flow.id)).toEqual([
				"in-1",
				"in-2",
				"out-3",
				"out-4",
				"out-5",
				"out-6",
				"out-7",
			])
			expect(flows.map((flow) => flow.displayLabel).slice(2)).toEqual([
				"Home & rent",
				"Food",
				"Getting around",
				"Costs for Mai",
				"Insurance",
			])
			expect(flows.map((flow) => flow.frequency).slice(2)).toEqual([
				"monthly",
				"monthly",
				"monthly",
				"monthly",
				"annual",
			])
			const owners = new Map(
				(shown.scenario.household?.owners ?? []).map((one) => [one.path, one.person]),
			)
			expect(owners.get("flows.out-3")).toBe("me")
			expect(owners.get("flows.out-4")).toBe("shared")
			expect(owners.get("flows.out-5")).toBe("partner")
			expect(owners.get("flows.out-6")).toBe("shared")
			expect(owners.get("flows.out-7")).toBe("shared")
			// The child is born 2021-06, so 22 ends in June 2043 and 25 in June 2046.
			expect(flows.find((flow) => flow.id === "out-6")?.end).toBe(
				untilAge === "25" ? "2046-06-30" : "2043-06-30",
			)
			expect(errors).toEqual([])
		} finally {
			await stop()
		}
	})
}
