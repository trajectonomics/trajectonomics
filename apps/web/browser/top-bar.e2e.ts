import { expect, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo } from "./demo"
import { outlineStyle, tabTo } from "./shell"

// The top bar (web #927, 0051): the menu button and the plan switcher, the latter hidden under the MVP. Display
// settings live on Settings → Display, and the As-of date is stated by the pages that read it.
test("the top bar holds only the menu button and the plan switcher", async ({ page }) => {
	test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/")

	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
	await expect(page.locator("header h1 + p")).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toContain("Net worth")

	await expect(page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })).toBeVisible()
	await expect(page.getByRole("button", { name: "Hide amounts" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Display options" })).toHaveCount(0)
	await expect(page.getByTitle(/^Figures as of /)).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toMatch(/openretire \d/)
})

test("the top bar holds only the menu button", async ({ page }) => {
	test.skip(!ONE_PLAN_MVP, "the MVP hides the plan switcher (web ADR 0051)")
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/")

	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
	await expect(page.locator("header h1 + p")).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toContain("Net worth")

	// The menu button is `lg:hidden`: it belongs to the phone width, not the wide screen.
	await expect(page.getByRole("button", { name: "Open the menu" })).toBeVisible()
	await expect(page.getByRole("button", { name: /^Plan: / })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Hide amounts" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Display options" })).toHaveCount(0)
	await expect(page.getByTitle(/^Figures as of /)).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toMatch(/openretire \d/)

	await page.setViewportSize({ width: 1280, height: 800 })
	await expect(page.getByRole("button", { name: /^Plan: / })).toHaveCount(0)
})

test("the Year / Month toggle is only on Cash flow", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/")
	await expect(page.locator('header input[name="span"]')).toHaveCount(2)
	for (const path of ["/", "/tax/", "/net-worth/"]) {
		await openDemo(page, path)
		await expect(page.locator('header input[name="span"]'), path).toHaveCount(0)
	}
})

test("the plan button shows a focus ring to a keyboard", async ({ page }) => {
	test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/")
	const button = page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })
	await button.focus()
	await page.keyboard.press("Shift+Tab")
	await page.keyboard.press("Tab")
	const style = await button.evaluate((element) => getComputedStyle(element).outlineStyle)
	expect(style).toBe("solid")
})

test("the menu button shows a focus ring to a keyboard", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/")
	const button = page.getByRole("button", { name: "Open the menu" })
	await tabTo(page, button)
	expect(await outlineStyle(button), "the menu button's focus ring").toBe("solid")
})

test("the openretire commands switch draws a focus ring to a keyboard", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/settings/display/")
	const commands = page.getByRole("button", { name: "Show openretire commands" })
	await tabTo(page, commands)
	expect(await outlineStyle(commands), "the openretire commands switch's focus ring").toBe("solid")
})

test("the Dashboard is light only, whatever the system asks and whatever was stored", async ({
	page,
}) => {
	// A dark system preference and a stored dark theme: the page still states the light Theme at first paint.
	await page.emulateMedia({ colorScheme: "dark" })
	await page.addInitScript(() => localStorage.setItem("traj.theme", "dark"))
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/settings/display/")
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
	expect(
		await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
		"the page's background",
	).toBe("rgb(250, 247, 240)")
	await expect(page.getByRole("button", { name: "Light theme" })).toHaveCount(0)
})

test("a stored Hide amounts is ignored", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/", { hideAmounts: true })
	await expect(page.locator("[data-flow-amount]").first()).toBeVisible()
	await expect(page.getByText("amount hidden")).toHaveCount(0)
})
