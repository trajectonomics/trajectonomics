import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { fillYou, type Shown } from "./start-you"

// Step You on a real `traj` ledger (design A and E): a person adds themselves, a partner and a child, Next saves
// the one plan, and `scenario show` in that scratch TRAJ_HOME holds the household. The suite's own servers hold a
// fictional ledger, so this check spawns its own empty one (the `scratch-writers` project keeps its writes serial).
for (const width of [360, 1280] as const) {
	test(`step You saves a household and opens Work at ${width}px`, async ({ page }) => {
		test.setTimeout(240_000)
		const { server, stop } = await startNoLedger("empty")
		try {
			const errors = await fillYou(page, width, server.url)
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/you-filled.png`,
				fullPage: true,
			})
			if (width === 360) await expectNoSideScroll(page)

			await page.getByRole("button", { name: "Next: work" }).click()
			await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
			await expect(page.getByRole("heading", { name: "What do you do?" })).toBeVisible()

			const shown = (await scratchTraj(server.traj, server.home, [
				"scenario",
				"show",
				"My plan",
			])) as Shown
			expect(shown.scenario.main).toBe(true)
			expect(shown.scenario.household?.people).toEqual([
				{
					id: "me",
					displayLabel: "Ploy",
					role: "holder",
					born: "2003-06",
					lifeExpectancy: 90,
					gender: "woman",
				},
				{
					id: "partner",
					displayLabel: "Ton",
					role: "partner",
					born: "2003-06",
					lifeExpectancy: 85,
					gender: "man",
				},
				{
					id: "dep-1",
					displayLabel: "Mai",
					role: "dependent",
					relation: "child",
					born: "2021-06",
					lifeExpectancy: 90,
				},
			])
			expect(errors).toEqual([])
		} finally {
			await stop()
		}
	})
}
