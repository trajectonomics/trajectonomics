import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The owner's follow-up on the Overview: the accent area follows the viewing date, the stop date is a flag
// only, and landing (or going home) shows today.

test("the accent area's left edge follows the viewing rule", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	await slider.focus()
	for (let step = 0; step < 24; step++) await page.keyboard.press("ArrowRight")
	const area = await page.locator("[data-focus-after-area]").boundingBox()
	const rule = await page.locator("[data-viewing-rule]").boundingBox()
	expect(area, "the after area is drawn").not.toBeNull()
	expect(rule, "the viewing rule is drawn").not.toBeNull()
	expect(
		Math.abs((area?.x ?? 0) - (rule?.x ?? 0)),
		"the area's left edge minus the rule's x",
	).toBeLessThanOrEqual(1)
})

test("the stop date is a pennant and its words, with no dashed rule or circle", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await expect(page.locator("[data-focus-stop-pennant]")).toBeVisible()
	await expect(page.locator("[data-focus-stop]")).toContainText("Stop work · Oct 2040")
	const rule = await page.locator("[data-focus-chart] line[stroke-dasharray='4 4']").count()
	expect(rule, "the stop's dashed rule").toBe(0)
})

test("the Overview opens on the As-of month", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await expect(page.getByRole("combobox", { name: "Viewing date" })).toHaveValue("Oct 2026 · today")
	expect(new URL(page.url()).searchParams.has("at"), "no at in the address").toBe(false)
})

test("the brand link drops at, so going home lands on today", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/?at=2030-01", { theme: "light" })
	const brand = page.locator("[data-site-brand]")
	await expect(brand).toHaveAttribute("href", "/?demo=1")
	await brand.click()
	await expect(page.getByRole("combobox", { name: "Viewing date" })).toHaveValue("Oct 2026 · today")
	expect(new URL(page.url()).searchParams.has("at"), "no at in the address").toBe(false)
})
