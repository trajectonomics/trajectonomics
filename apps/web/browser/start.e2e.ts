import { expect, test } from "@playwright/test"
import { chooseBeforeLoad, SCREENSHOTS } from "./demo"
import { focusPointProblems } from "./focus-point"
import { expectNoSideScroll } from "./guided-plan"
import { addAccount, startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"

// The first run, on a home with no ledger: Welcome, Start, the empty Accounts screen, two accounts through the one
// add-accounts Edit, and the figure the CLI reads back. The suite's own servers all have a ledger, so this check
// spawns its own no-ledger server under a fresh scratch home, one per width.
const WIDTHS_PX = [360, 1280] as const
const HEIGHT_PX = 800

for (const width of WIDTHS_PX) {
	test(`a new ledger runs from Welcome to Accounts at ${width}px`, async ({ page }) => {
		test.setTimeout(180_000)
		const { server, stop } = await startNoLedger()
		const shoot = async (name: string): Promise<void> => {
			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			await page.screenshot({ path: `${SCREENSHOTS}/start/${width}/${name}`, fullPage: true })
		}
		try {
			await page.setViewportSize({ width, height: HEIGHT_PX })
			await chooseBeforeLoad(page, { theme: "light" })

			await page.goto(server.url)
			await expect(page).toHaveURL(/\/start\/$/)
			await expect(page).toHaveTitle("Welcome · Trajectonomics")
			await shoot("1-welcome.png")
			expect(await page.evaluate(focusPointProblems), "Welcome").toEqual([])
			await expectNoSideScroll(page)

			// With no ledger, every page sends the visit back to Welcome.
			await page.goto(`${server.url}net-worth/`)
			await expect(page).toHaveURL(/\/start\/$/)

			await page.getByRole("button", { name: "Start" }).click()
			await expect(page).toHaveURL(/\/start\/accounts\/$/, { timeout: 90_000 })
			await expect(page.getByRole("heading", { name: "What do you have?" })).toBeVisible()

			// Check in's dead end: a ledger with no account yet.
			await page.goto(`${server.url}check-in/`)
			await expect(page.getByText("Add your accounts first.")).toBeVisible()
			await expect(page.getByRole("link", { name: "Add accounts →" })).toBeVisible()
			await shoot("3-check-in-before.png")
			await page.goto(`${server.url}start/accounts/`)

			await addAccount(page, "bank", "Savings", "250000")
			await expect(page.locator("#start-tile-bank")).toBeFocused()
			await addAccount(page, "card", "Card", "12,000")

			// The CLI's own report, read back off the scratch ledger, and the figure the page shows.
			const report = (await scratchTraj(server.traj, server.home, [
				"report",
				"networth",
				"--as-of",
				"2026-11-30",
			])) as { totals: { amount: string }[] }
			expect(report.totals[0]?.amount, "report networth totals[0]").toBe("238000.00")
			await expect(page.locator("[data-focus-answer]")).toContainText("238,000.00")
			await shoot("2-accounts.png")
			expect(await page.evaluate(focusPointProblems), "Accounts").toEqual([])
			await expectNoSideScroll(page)

			await page.getByRole("link", { name: "Next: your plan" }).click()
			await expect(page).toHaveURL(/\/plans\/new\/$/)

			// With an account in the ledger, Check in has no dead end and Home stays on the Overview.
			await page.goto(`${server.url}check-in/`)
			await expect(page.getByText("Add your accounts first.")).toHaveCount(0)
			await expect(page.getByRole("link", { name: "Add accounts →" })).toHaveCount(0)
			await shoot("4-check-in-after.png")
			await page.goto(server.url)
			await expect(page).toHaveURL(server.url)
			await expect(page).not.toHaveURL(/\/start\//)
		} finally {
			await stop()
		}
	})
}
