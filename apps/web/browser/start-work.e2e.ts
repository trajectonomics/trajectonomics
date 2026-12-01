import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { fillYou, type Shown } from "./start-you"

// Step Work on a real `traj` ledger (design): a couple saved at You chooses a job each, types both salaries, adds a
// shared Bonus and splits the pot, Next saves the one plan, and `scenario show` holds the Flows, Owners and jobs.
// The suite's own servers hold a fictional ledger, so this check spawns its own empty one.
for (const width of [360, 1280] as const) {
	test(`step Work saves jobs, incomes and the pot at ${width}px`, async ({ page }) => {
		test.setTimeout(300_000)
		const { server, stop } = await startNoLedger("empty")
		try {
			const errors = await fillYou(page, width, server.url)
			await page.getByRole("button", { name: "Next: work" }).click()
			await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
			await expect(page.getByRole("heading", { name: "What do you do?" })).toBeVisible()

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
			await page
				.getByRole("group", { name: "Ploy" })
				.getByRole("button", { name: "+ Bonus" })
				.click()
			await page.locator("#work-in-3-amount").fill("50000")
			await page.locator("#work-in-3-owner").selectOption("shared")
			await page.getByRole("button", { name: "Each our own, plus a shared pot" }).click()
			await page.locator("#work-pot-me").fill("15000")
			await page.locator("#work-pot-partner").fill("14000")

			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/work-filled.png`,
				fullPage: true,
			})
			if (width === 360) await expectNoSideScroll(page)

			await page.getByRole("button", { name: "Next: spending" }).click()
			await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
			await expect(
				page.getByRole("heading", { name: "What does life cost each month?" }),
			).toBeVisible()

			const shown = (await scratchTraj(server.traj, server.home, [
				"scenario",
				"show",
				"My plan",
			])) as Shown
			const work = new Map(
				(shown.scenario.household?.people ?? []).map((one) => [one.id, one.work]),
			)
			expect(work.get("me")).toBe("teacher")
			expect(work.get("partner")).toBe("tech")
			expect(shown.scenario.document?.flows.map((flow) => flow.id)).toEqual([
				"in-1",
				"in-2",
				"in-3",
			])
			expect(shown.scenario.household?.owners).toEqual([
				{ path: "flows.in-1", person: "me" },
				{ path: "flows.in-2", person: "partner" },
				{ path: "flows.in-3", person: "shared" },
			])
			expect((shown.scenario.household?.pot ?? []).map((entry) => entry.person)).toEqual([
				"me",
				"partner",
			])
			expect(errors).toEqual([])
		} finally {
			await stop()
		}
	})
}

test("step Work takes a spaced amount and two identical Bonus rows at 1280px", async ({ page }) => {
	test.setTimeout(300_000)
	const { server, stop } = await startNoLedger("empty")
	try {
		const errors = await fillYou(page, 1280, server.url)
		await page.getByRole("button", { name: "Next: work" }).click()
		await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
		await page
			.locator('[aria-labelledby="work-me-work"]')
			.getByRole("button", { name: "Teacher", exact: true })
			.click()
		await page.locator("#work-in-1-amount").fill("25 000")
		const holder = page.getByRole("group", { name: "Ploy" })
		for (const id of ["in-2", "in-3"]) {
			await holder.getByRole("button", { name: "+ Bonus" }).click()
			await page.locator(`#work-${id}-amount`).fill("5000")
		}
		await page.getByRole("button", { name: "Next: spending" }).click()
		await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
		expect(errors).toEqual([])
	} finally {
		await stop()
	}
})
