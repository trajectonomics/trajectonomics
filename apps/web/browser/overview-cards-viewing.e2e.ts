import { expect, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The Overview's dated cards follow `?at=`: the month under the title and the page the card opens.
const TAX = '[data-summary-grid] [data-card^="Tax for"]'

test("the Tax card follows a past and a future month, and its link carries the month", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", {})
	const card = page.locator(TAX)
	await expect(card).toContainText("99k")
	await expect(card.locator("[data-card-at]")).toHaveCount(0)

	await openDemo(page, "/?at=2025-06", {})
	await expect(card.locator("[data-card-at]")).toHaveText("at Jun 2025")
	await expect(card.getByRole("link", { name: /^Tax for/ })).toHaveAttribute("href", /at=2025-06/)

	await openDemo(page, "/?at=2030-06", {})
	await expect(card.locator("[data-card-at]")).toHaveText("at Jun 2030")
	await expect(card.getByRole("link", { name: /^Tax for/ })).toHaveAttribute("href", /at=2030-06/)
})

test(`a dated Overview has ${ONE_PLAN_MVP ? "two" : "three"} tagged cards and no sideways scroll on a phone`, async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/?at=2025-06", {})
	await expect(page.locator("[data-summary-grid] [data-card-at]")).toHaveCount(ONE_PLAN_MVP ? 2 : 3)

	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/?at=2025-06", {})
	await expect(page.locator("[data-summary-grid] [data-card-at]")).toHaveCount(ONE_PLAN_MVP ? 2 : 3)
	const fit = await measureOverflow(page, true)
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
})
