import { expect, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"
import { PAGES, pageName } from "./pages"

// The openretire commands under every Details are a Display setting, off by default (#937). A page opens with
// no command block at all, and the two pages that state one show it once the switch is on.
const WIDTH_PX = 1280
const HEIGHT_PX = 800

/**
 * The text of every openretire command on the page: any `code` whose text starts with `openretire `, in a Details
 * block or in a table cell. `openretire dashboard` is the advice to start the Dashboard, not the command a
 * figure came from, so it stays.
 */
function commands(page: Page): Promise<string[]> {
	return page
		.locator("code")
		.evaluateAll((codes) =>
			codes
				.map((code) => (code.textContent ?? "").trim())
				.filter(
					(text) => text.startsWith("openretire ") && !text.startsWith("openretire dashboard"),
				),
		)
}

for (const path of PAGES) {
	test(`${pageName(path)} hides the openretire commands with the switch off`, async ({ page }) => {
		await page.setViewportSize({ width: WIDTH_PX, height: HEIGHT_PX })
		await openDemo(page, path, {})
		expect(await commands(page), "command blocks with the switch off").toEqual([])
	})
}

for (const path of ["/projection/years/", "/net-worth/", "/health/"]) {
	test(`${pageName(path)} shows the openretire commands with the switch on`, async ({ page }) => {
		await page.setViewportSize({ width: WIDTH_PX, height: HEIGHT_PX })
		await page.addInitScript(() => localStorage.setItem("traj.showCommands", "1"))
		await openDemo(page, path, {})
		expect((await commands(page)).length, "command blocks with the switch on").toBeGreaterThan(0)
	})
}
