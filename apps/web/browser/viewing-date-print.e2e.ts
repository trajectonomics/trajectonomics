import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

/** The print line names the viewing month only on the pages that read it (web ADR 0033); the top-bar menu does not print. */
test("a printed Tax or Cash flow page opens with Viewing Jun 2030, and a page that ignores the date does not", async ({
	page,
}) => {
	await openDemo(page, "/tax/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(page.locator("[data-print-header]")).toBeVisible()
	await expect(page.locator("[data-print-header]")).toContainText("Viewing Jun 2030")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()

	await page.emulateMedia({ media: "screen" })
	await openDemo(page, "/cash-flow/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2030")

	await page.emulateMedia({ media: "screen" })
	await openDemo(page, "/projection/?at=2030-06", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(heading).toBeVisible()
	await expect(heading).not.toContainText("Viewing")
})
