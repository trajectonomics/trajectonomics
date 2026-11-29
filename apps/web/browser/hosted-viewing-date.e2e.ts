import { expect, test } from "@playwright/test"
import { logRequests, openHosted, strays } from "./hosted"
import { chooseViewing, typeViewing, viewingInput } from "./viewing-date"

// The viewing date on the hosted Demo (web ADRs 0039, 0028): the searchable menu is a read control, so the Fence keeps
// its input and choices on, and moving the date writes the address and sends nothing.
test("the hosted Demo keeps the viewing menu on, and writes only the address", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/tax/", "light", "?at=2030-06")
	await expect(page.getByRole("group", { name: "Viewing date" })).toBeVisible()
	await expect(viewingInput(page)).toBeEnabled()
	await expect(viewingInput(page)).toHaveValue("Tax year 2030")

	await typeViewing(page, "2031-06")
	await expect(page).toHaveURL(/[?&]at=2031-12/)

	await chooseViewing(page, "This tax year")
	await expect(page).not.toHaveURL(/[?&]at=/)
	expect(strays(requests), "no request leaves the hosted build").toEqual([])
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
