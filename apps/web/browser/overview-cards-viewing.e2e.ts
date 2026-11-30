import { expect, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The Overview's dated cards follow `?at=`: the month, its figure and the page the card opens.
const NET_WORTH = '[data-summary-grid] [data-card="Net worth"]'

test("the Net worth card follows a past and a future month, and its link carries the month", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const card = page.locator(NET_WORTH)
	await expect(card).toContainText("1.21M")
	await expect(card.locator("[data-card-at]")).toHaveCount(0)

	await openDemo(page, "/?at=2025-06", { theme: "light" })
	await expect(card).toContainText("462k")
	await expect(card).not.toContainText("1.21M")
	await expect(card.locator("[data-card-at]")).toHaveText("at Jun 2025")
	await expect(card.getByRole("link", { name: "Net worth" })).toHaveAttribute("href", /at=2025-06/)

	await openDemo(page, "/?at=2030-06", { theme: "light" })
	await expect(card).toContainText("3.38M")
	await expect(card.locator("[data-card-at]")).toHaveText("at Jun 2030")
	await expect(card.getByRole("link", { name: "Net worth" })).toHaveAttribute("href", /at=2030-06/)
})

test(`a dated Overview has ${ONE_PLAN_MVP ? "three" : "four"} tagged cards and no sideways scroll on a phone`, async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/?at=2025-06", { theme: "light" })
	await expect(page.locator("[data-summary-grid] [data-card-at]")).toHaveCount(ONE_PLAN_MVP ? 3 : 4)

	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/?at=2025-06", { theme: "light" })
	await expect(page.locator("[data-summary-grid] [data-card-at]")).toHaveCount(ONE_PLAN_MVP ? 3 : 4)
	const fit = await measureOverflow(page, true)
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
})
