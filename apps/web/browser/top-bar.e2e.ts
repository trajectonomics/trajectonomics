import { expect, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo, settle } from "./demo"
import { outlineStyle, tabTo } from "./shell"

// The top bar (web #927, 0051): the menu button and the plan switcher, the latter hidden under the MVP. Display
// settings live on Settings → Display, and the As-of date is stated by the pages that read it.
test("the top bar holds only the menu button and the plan switcher", async ({ page }) => {
	test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })

	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
	await expect(page.locator("header h1 + p")).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toContain("Net worth")

	await expect(page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })).toBeVisible()
	await expect(page.getByRole("button", { name: "Hide amounts" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Display options" })).toHaveCount(0)
	await expect(page.getByTitle(/^Figures as of /)).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toMatch(/traj \d/)
})

test("the top bar holds only the menu button", async ({ page }) => {
	test.skip(!ONE_PLAN_MVP, "the MVP hides the plan switcher (web ADR 0051)")
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })

	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
	await expect(page.locator("header h1 + p")).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toContain("Net worth")

	// The menu button is `lg:hidden`: it belongs to the phone width, not the wide screen.
	await expect(page.getByRole("button", { name: "Open the menu" })).toBeVisible()
	await expect(page.getByRole("button", { name: /^Plan: / })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Hide amounts" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Display options" })).toHaveCount(0)
	await expect(page.getByTitle(/^Figures as of /)).toHaveCount(0)
	expect(await page.getByRole("banner").textContent()).not.toMatch(/traj \d/)

	await page.setViewportSize({ width: 1280, height: 800 })
	await expect(page.getByRole("button", { name: /^Plan: / })).toHaveCount(0)
})

test("the Year / Month toggle is only on Cash flow", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/", { theme: "light" })
	await expect(page.locator('header input[name="span"]')).toHaveCount(2)
	for (const path of ["/", "/tax/", "/net-worth/"]) {
		await openDemo(page, path, { theme: "light" })
		await expect(page.locator('header input[name="span"]'), path).toHaveCount(0)
	}
})

test("the plan button shows a focus ring to a keyboard", async ({ page }) => {
	test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })
	const button = page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })
	await button.focus()
	await page.keyboard.press("Shift+Tab")
	await page.keyboard.press("Tab")
	const style = await button.evaluate((element) => getComputedStyle(element).outlineStyle)
	expect(style).toBe("solid")
})

test("the menu button shows a focus ring to a keyboard", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/net-worth/", { theme: "light" })
	const button = page.getByRole("button", { name: "Open the menu" })
	await tabTo(page, button)
	expect(await outlineStyle(button), "the menu button's focus ring").toBe("solid")
})

test("the Theme switch draws a focus ring to a keyboard", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/settings/display/", { theme: "light" })
	const dark = page.getByRole("button", { name: "Dark theme" })
	await tabTo(page, dark)
	expect(await outlineStyle(dark), "the Theme switch's focus ring").toBe("solid")
})

test("Settings → Display offers the Theme switch and keeps the choice", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/settings/display/", { theme: "light" })
	const dark = page.getByRole("button", { name: "Dark theme" })
	await expect(dark).toHaveAttribute("aria-pressed", "false")

	await dark.click()
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
	await expect(dark).toHaveAttribute("aria-pressed", "true")
	// The choice is a preference, stored where the next load reads it.
	expect(await page.evaluate(() => localStorage.getItem("traj.theme")), "the stored theme").toBe(
		"dark",
	)

	// `openDemo`'s own script stores light before the page's script runs, so this load states light: the page reads
	// the theme in storage either way, and the switch states the theme it read.
	await page.goto("/settings/display/?demo=1")
	await settle(page, "light")
	await expect(page.getByRole("button", { name: "Dark theme" })).toHaveAttribute(
		"aria-pressed",
		"false",
	)
})

test("a stored Hide amounts is ignored", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/", { theme: "light", hideAmounts: true })
	await expect(page.locator("[data-flow-amount]").first()).toBeVisible()
	await expect(page.getByText("amount hidden")).toHaveCount(0)
})
