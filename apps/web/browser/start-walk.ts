import { expect, type Page } from "@playwright/test"
import { focusPointProblems } from "./focus-point"
import { expectNoSideScroll } from "./guided-plan"

/** A page that draws the first run's full page: no sidebar, no top bar and no footer. */
export async function expectFullPage(
	page: Page,
	shoot: (name: string) => Promise<void>,
): Promise<void> {
	await expect(page.locator("#page-menu")).toHaveCount(0)
	await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0)
	await expect(page.getByLabel("Open the menu")).toHaveCount(0)
	await expect(page.getByText("Every figure is a traj result.")).toHaveCount(0)
	await shoot("1-welcome.png")
	expect(await page.evaluate(focusPointProblems), "Welcome").toEqual([])
	await expectNoSideScroll(page)
}

/** Welcome through Have & owe, tapping Skip on Have: the plan this walk brings to Stop has no income. */
export async function walkToStop(
	page: Page,
	url: string,
	shoot: (name: string) => Promise<void>,
): Promise<void> {
	await page.goto(url)
	await expect(page).toHaveURL(/\/start\/$/)
	await expect(page).toHaveTitle("Welcome · Trajectonomics")
	await expect(
		page.getByRole("heading", { name: "See your life and money in one picture" }),
	).toBeVisible()
	await expectFullPage(page, shoot)

	// With no ledger, every page sends the visit back to Welcome.
	await page.goto(`${url}net-worth/`)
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
	await expect(page.getByRole("heading", { name: "What does life cost each month?" })).toBeVisible()

	// Spending is a form now: its Next saves the empty costs and opens Have & owe.
	await page.getByRole("button", { name: "Next: what you have" }).click()
	await expect(page).toHaveURL(/\/start\/have\/$/, { timeout: 120_000 })
	await expect(
		page.getByRole("heading", { name: "What do you have, and what do you owe?" }),
	).toBeVisible()

	// Have & owe is a form now: this plan has no income, so Next would open Stop; Skip writes nothing and does.
	await page.getByRole("link", { name: "Skip for now" }).click()
	await expect(page).toHaveURL(/\/start\/stop\/$/)
}
