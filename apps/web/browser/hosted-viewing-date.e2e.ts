import { expect, test } from "@playwright/test"
import { logRequests, openHosted, strays } from "./hosted"

// The viewing date on the hosted Demo (web ADR 0033, web ADR 0028): the picker is a read control, so the fence keeps
// its two selects and its Today button on, and moving the date writes the address and sends nothing.
test("the hosted Demo keeps the viewing date's picker and Today on, and writes only the address", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openHosted(page, "/tax/", "light", "?at=2030-06")
	const picker = page.getByRole("group", { name: "Viewing date" })
	await expect(picker).toBeVisible()
	await expect(page.locator("#viewing-month-select")).toBeEnabled()
	await expect(page.locator("#viewing-year-select")).toBeEnabled()
	await expect(page.locator("#viewing-year-select")).toHaveValue("2030")

	await page.locator("#viewing-year-select").selectOption("2031")
	await expect(page).toHaveURL(/[?&]at=2031-06/)

	const today = picker.getByRole("button", { name: "Today" })
	await expect(today).toBeEnabled()
	await today.click()
	await expect(page).not.toHaveURL(/[?&]at=/)
})

// The Overview marker is a read control too (web ADR 0033): the fence keeps it on and it writes only the address.
test("the hosted Demo keeps the Overview marker on, and its keys write only the address", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/", "light", "?at=2026-11")
	const slider = page.getByRole("slider", { name: "Viewing date" })
	await expect(slider).toBeVisible()
	await expect(slider).toBeEnabled()
	await expect(slider).toHaveAttribute("aria-valuetext", /^Nov 2026, in 1 month, net worth /)
	await slider.focus()
	await page.keyboard.press("ArrowRight")
	await expect(page).toHaveURL(/[?&]at=2026-12/)
	expect(strays(requests), "no request leaves the hosted build").toEqual([])
})
