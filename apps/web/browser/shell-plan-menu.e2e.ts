import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS } from "./demo"
import { menuOf, outlineStyle, PHONE_PX, tabTo, WIDE_PX } from "./shell"

// The shell's keyboard and focus rules under the one-plan MVP (web ADR 0049): the plan section is gone, and a nav
// link and the Settings heading still draw a focus ring.

test("the top bar has no plan button or menu", async ({ page }) => {
	await page.setViewportSize(WIDE_PX)
	await openDemo(page, "/net-worth/", { theme: "light" })
	await expect(page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })).toHaveCount(0)
	await expect(page.getByRole("menu", { name: "Plans" })).toHaveCount(0)
})

test("a nav link and the Settings heading draw a focus ring when the keyboard reaches them", async ({
	page,
}) => {
	await page.setViewportSize(WIDE_PX)
	await openDemo(page, "/net-worth/", { theme: "light" })
	const nav = page.getByRole("navigation", { name: "Pages" })
	const link = nav.getByRole("link", { name: "Net worth", exact: true })
	const heading = nav.getByRole("button", { name: "Settings", exact: true })

	await tabTo(page, link)
	expect(await outlineStyle(link), "the nav link's focus ring").toBe("solid")

	await tabTo(page, heading)
	expect(await outlineStyle(heading), "the group heading's focus ring").toBe("solid")
})

test("photographs the open menu drawer at a phone's width", async ({ page }) => {
	await page.setViewportSize(PHONE_PX)
	await openDemo(page, "/net-worth/", { theme: "light" })
	const { button, drawer } = menuOf(page)
	await button.click()
	await expect(drawer).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/shell/360/nav-drawer.png` })
})
