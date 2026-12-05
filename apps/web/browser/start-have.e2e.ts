import { expect, test } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { type Accounts, type Plan, saveCashBox, saveToHave } from "./start-have"
import { checkPicture, expectPictureAtTop } from "./start-have-picture"

// Step Have & owe on a real `traj` ledger (design): the couple's bank Account and a car loan join the ledger, the plan
// states each Owner by ledger id, and Skip adds nothing. The suite's own servers hold a fictional ledger, so each check
// spawns its own empty one (the `scratch-writers` project keeps writes serial).
for (const width of [360, 1280] as const) {
	test(`step Have & owe saves Accounts and opens Tax at ${width}px`, async ({ page }) => {
		test.setTimeout(300_000)
		const { server, stop } = await startNoLedger("empty")
		try {
			const errors = await saveToHave(page, width, server.url)
			await checkPicture(page, width)
			await page.locator("#have-1-name").fill("Bangkok Bank")
			await page.locator("#have-1-value").fill("120000")
			await page.locator("#have-1-owner").selectOption("partner")
			await page.getByRole("button", { name: "+ Add" }).click()
			await page.getByRole("button", { name: "Loan or mortgage", exact: true }).click()
			await page.locator("#have-2-name").fill("Car loan")
			await page.locator("#have-2-value").fill("300000")
			await page.locator("#have-2-owner").selectOption("shared")

			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			if (width === 1280) await expectPictureAtTop(page)
			await page.screenshot({
				path: `${SCREENSHOTS}/start/${width}/have-filled.png`,
				fullPage: true,
			})
			if (width === 360) await expectNoSideScroll(page)

			await page.getByRole("button", { name: "Next: your tax" }).click()
			await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })

			const accounts = (await scratchTraj(server.traj, server.home, [
				"account",
				"list",
			])) as Accounts
			const bank = accounts.accounts.find((one) => one.name === "Bangkok Bank")
			const loan = accounts.accounts.find((one) => one.name === "Car loan")
			expect(bank?.type).toBe("asset")
			expect(loan?.type).toBe("liability")

			const shown = (await scratchTraj(server.traj, server.home, [
				"scenario",
				"show",
				"My plan",
			])) as Plan
			const owners = new Map(
				(shown.scenario.household?.owners ?? []).map((one) => [one.path, one.person]),
			)
			expect(owners.get(`accounts.${bank?.id}`)).toBe("partner")
			expect(owners.get(`accounts.${loan?.id}`)).toBe("shared")
			expect(shown.scenario.document?.accounts.map((one) => one.id)).toEqual(
				expect.arrayContaining([bank?.id, loan?.id]),
			)
			expect(errors).toEqual([])
		} finally {
			await stop()
		}
	})
}

test("a row typed as Cash box survives a listed Cash at 1280px", async ({ page }) => {
	test.setTimeout(300_000)
	const { server, stop } = await startNoLedger("empty")
	try {
		const errors = await saveToHave(page, 1280, server.url)
		await saveCashBox(page, server)
		expect(errors).toEqual([])
	} finally {
		await stop()
	}
})

test("Skip for now opens Tax and adds no Account at 1280px", async ({ page }) => {
	test.setTimeout(300_000)
	const { server, stop } = await startNoLedger("empty")
	try {
		const errors = await saveToHave(page, 1280, server.url)
		await page.getByRole("link", { name: "Skip for now" }).click()
		await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })
		const accounts = (await scratchTraj(server.traj, server.home, ["account", "list"])) as Accounts
		expect(accounts.accounts).toEqual([])
		const shown = (await scratchTraj(server.traj, server.home, [
			"scenario",
			"show",
			"My plan",
		])) as Plan
		const paths = (shown.scenario.household?.owners ?? []).map((one) => one.path)
		expect(paths.some((path) => path.startsWith("accounts."))).toBe(false)
		expect(errors).toEqual([])
	} finally {
		await stop()
	}
})
