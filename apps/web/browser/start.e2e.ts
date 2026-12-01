import { expect, test } from "@playwright/test"
import { chooseBeforeLoad, SCREENSHOTS } from "./demo"
import { focusPointProblems } from "./focus-point"
import { expectNoSideScroll } from "./guided-plan"
import { startNoLedger } from "./no-ledger"

// The first run, on a home with no ledger (design A): Welcome, Start, the six-step setup's placeholder screens, and
// the final one. The suite's own servers all have a ledger, so this check spawns its own no-ledger server under a
// fresh scratch home, one per width.
const WIDTHS_PX = [360, 1280] as const
const HEIGHT_PX = 800

const WALK = [{ next: "See my life", path: /\/start\/life\/$/, heading: "Your life" }] as const

for (const width of WIDTHS_PX) {
	test(`a new ledger runs from Welcome to Your life at ${width}px`, async ({ page }) => {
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
			await expect(
				page.getByRole("heading", { name: "See your life and money in one picture" }),
			).toBeVisible()
			// The first run draws full page: no sidebar, no top bar and no footer.
			await expect(page.locator("#page-menu")).toHaveCount(0)
			await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0)
			await expect(page.getByLabel("Open the menu")).toHaveCount(0)
			await expect(page.getByText("Every figure is a traj result.")).toHaveCount(0)
			await shoot("1-welcome.png")
			expect(await page.evaluate(focusPointProblems), "Welcome").toEqual([])
			await expectNoSideScroll(page)

			// With no ledger, every page sends the visit back to Welcome.
			await page.goto(`${server.url}net-worth/`)
			await expect(page).toHaveURL(/\/start\/$/)
			await expect(
				page.getByRole("heading", { name: "See your life and money in one picture" }),
			).toBeVisible()

			await page.getByRole("button", { name: "Start" }).click()
			await expect(page).toHaveURL(/\/start\/you\/$/, { timeout: 90_000 })
			await expect(page.getByRole("heading", { name: "Who's in your plan?" })).toBeVisible()
			await page.getByLabel("Your name").fill("Ploy")
			await shoot("2-you.png")
			expect(await page.evaluate(focusPointProblems), "You").toEqual([])
			await expectNoSideScroll(page)

			// Step You is a form now: its Next saves the household, and the page opens Work.
			await page.getByRole("button", { name: "Next: work" }).click()
			await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
			await expect(page.getByRole("heading", { name: "What do you do?" })).toBeVisible()

			// A student gets no pay row, so Work's Next saves without an amount and opens Spending.
			await page
				.locator('[aria-labelledby="work-me-work"]')
				.getByRole("button", { name: "Student / first job hunt" })
				.click()
			await page.getByRole("button", { name: "Next: spending" }).click()
			await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
			await expect(
				page.getByRole("heading", { name: "What does life cost each month?" }),
			).toBeVisible()

			// Spending is a form now: its Next saves the empty costs and opens Have & owe.
			await page.getByRole("button", { name: "Next: what you have" }).click()
			await expect(page).toHaveURL(/\/start\/have\/$/, { timeout: 120_000 })
			await expect(
				page.getByRole("heading", { name: "What do you have, and what do you owe?" }),
			).toBeVisible()

			// Have & owe is a form now: this plan has no income, so Next would open Stop; Skip writes nothing and does.
			await page.getByRole("link", { name: "Skip for now" }).click()
			await expect(page).toHaveURL(/\/start\/stop\/$/)

			for (const step of WALK) {
				await page.getByRole("link", { name: step.next }).click()
				await expect(page).toHaveURL(step.path)
				await expect(page.getByRole("heading", { name: step.heading })).toBeVisible()
			}
			await expect(page.getByRole("link", { name: "Open my Dashboard" })).toBeVisible()
		} finally {
			await stop()
		}
	})
}
