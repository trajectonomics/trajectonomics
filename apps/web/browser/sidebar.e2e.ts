import { expect, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"
import { menuOf, PHONE_PX, WIDE_PX } from "./shell"

// The sidebar puts its last group, Settings, at the bottom (web ADR 0054), on a desktop and in the phone drawer.

/** The gap between the last group's bottom and the sidebar's content bottom: 0 when it is pinned to the bottom. */
function lastGroupGap(page: Page): Promise<number> {
	return page.evaluate(() => {
		const aside = document.querySelector("#page-menu")
		const last = aside?.querySelector("nav")?.lastElementChild
		if (aside === null || aside === undefined || last === null || last === undefined)
			throw new Error("the sidebar holds no group")
		const contentBottom =
			aside.getBoundingClientRect().bottom -
			Number.parseFloat(getComputedStyle(aside).paddingBottom)
		return Math.abs(contentBottom - last.getBoundingClientRect().bottom)
	})
}

test("the Settings group sits at the bottom of the sidebar, on a desktop and in the phone drawer", async ({
	page,
}) => {
	await page.setViewportSize(WIDE_PX)
	await openDemo(page, "/net-worth/", {})
	const last = page.locator("#page-menu > nav > :last-child")
	await expect(last).toContainText("Settings")
	expect(await lastGroupGap(page), "the desktop sidebar").toBeLessThanOrEqual(0.5)

	await page.setViewportSize(PHONE_PX)
	await page.getByRole("button", { name: "Open the menu" }).click()
	await expect(menuOf(page).drawer).toBeVisible()
	expect(await lastGroupGap(page), "the phone drawer").toBeLessThanOrEqual(0.5)
})
