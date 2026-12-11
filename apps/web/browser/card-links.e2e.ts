import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// A card's heading link stretches over the card. A keyboard focus must show its ring around the card,
// and the card's own figures are part of that link: clicking a compact amount follows it (#826). The exact
// figure stays reachable in the amount's title and screen-reader text, and in the card's Details.

test("a keyboard-focused card link draws its ring around the card", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", {})

	const link = page.getByRole("heading", { level: 3, name: "Net worth" }).getByRole("link")
	await expect(link).toBeVisible()
	await link.focus()
	await page.keyboard.press("Shift+Tab")
	await page.keyboard.press("Tab")

	const ring = await link.evaluate((element) => ({
		link: getComputedStyle(element).outlineStyle,
		overlay: getComputedStyle(element, "::after").outlineStyle,
	}))
	expect(ring.overlay).toBe("solid")
})

test("clicking an Overview card's compact amount follows its stretched link", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", {})

	const card = page.locator("main section[data-card='Net worth']")
	const amount = card.locator("[title]").first()
	await expect(amount).toHaveAttribute("title", /^\d{1,3}(?:,\d{3})*\.\d{2}$/)
	await amount.scrollIntoViewIfNeeded()
	const box = (await amount.boundingBox())!
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
	await expect(page).toHaveURL(/\/net-worth\//)
})
