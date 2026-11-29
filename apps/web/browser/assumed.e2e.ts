import { expect, test } from "@playwright/test"
import { chooseBeforeLoad, openDemo, SCREENSHOTS, settle } from "./demo"
import { measureOverflow } from "./fit"

// The steps to a more accurate plan (web ADR 0032): Home's card ticks the steps the plan already does, and every
// unticked step is its own link. Its footer opens the full list on the Plan page, which a phone shows without a
// sideways scroll.
test("Home's card ticks the steps and opens the list on the Plan page, which fits a 360px screen", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 780 })
	await openDemo(page, "/?scenario=base", { theme: "light" })
	const card = page.getByRole("region", { name: "Make this plan more accurate" })
	await expect(card).toBeVisible()
	await expect(card).toContainText("6 of 8 done")
	await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "6")
	await expect(
		card.getByRole("link", { name: /^To do: Label each income for tax/ }),
	).toHaveAttribute("href", "/income/?scenario=base&demo=1")
	const home = await measureOverflow(page, true)
	expect(home.scrollWidth, "Home").toBeLessThanOrEqual(home.innerWidth)

	await card.getByRole("link", { name: "What this plan assumes →" }).click()
	await expect(page).toHaveURL(/\/projection\/\?scenario=base&demo=1#assumed$/)
	const list = page.locator("section#assumed")
	const heading = list.getByRole("heading", { level: 2, name: "Make this plan more accurate" })
	await expect(heading, "the list, scrolled to").toBeInViewport()
	await expect(list, "the steps").toContainText("closer to yours")
	await expect(list.getByRole("button", { name: /^Keep/ })).toHaveCount(0)
	const header = await page.locator("header").first().boundingBox()
	const box = await heading.boundingBox()
	expect(box?.y, "below the sticky header").toBeGreaterThanOrEqual(
		(header?.y ?? 0) + (header?.height ?? 0),
	)
	const plan = await measureOverflow(page, true)
	expect(plan.scrollWidth, "the Plan page").toBeLessThanOrEqual(plan.innerWidth)
})

test("the checklist card is photographed at 360px and 1280px", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/?scenario=base", { theme: "light" })
		const card = page.getByRole("region", { name: "Make this plan more accurate" })
		await expect(card).toBeVisible()
		await card.screenshot({ path: `${SCREENSHOTS}/accuracy-card-${width}.png` })
	}
})

test("an address that names the list lands on it once the figures are drawn", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 780 })
	await chooseBeforeLoad(page, { theme: "light" })
	await page.goto("/projection/?scenario=base&demo=1#assumed")
	await settle(page, "light")
	await expect(page.locator("section#assumed")).toBeInViewport()
})
