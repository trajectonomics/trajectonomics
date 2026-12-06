import { expect, test } from "@playwright/test"
import { dictionaryFor } from "../src/lib/language/languages"
import { homeOf, openPage } from "./pages"
import { VIEWPORTS } from "./viewports"

for (const language of ["en", "th"] as const) {
	const home = homeOf(language)

	test.describe(`the closing call to action on the ${home.name}`, () => {
		test("the closing section offers one link back to the live preview", async ({ page }) => {
			await openPage(page, home)
			const dictionary = dictionaryFor(language)
			const demo = page.locator("[data-closing-demo]")
			await expect(demo).toBeVisible()
			await expect(demo).toHaveAttribute("href", "#demo")
			await expect(demo).toHaveText(dictionary.ctaDemoLink)
			// The CLI link and the Copy control went with the install window (ADR 0046).
			await expect(page.locator("[data-closing] .window-exit")).toHaveCount(0)
			await expect(page.locator("[data-copy-prompt]")).toHaveCount(0)
			await expect(page.locator("[data-install-window]")).toHaveCount(0)
		})

		for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
			test(`the closing link is on screen and lands on the live window (${viewportName})`, async ({
				page,
			}) => {
				await page.setViewportSize(viewport)
				await openPage(page, home)
				const demo = page.locator("[data-closing-demo]")
				await demo.scrollIntoViewIfNeeded()
				await expect(demo).toBeInViewport()
				await demo.click()
				await expect(page).toHaveURL(/#demo$/)
				await expect(page.locator("#demo")).toBeInViewport()
			})
		}

		test("an inbound #install link still lands on the closing download block", async ({ page }) => {
			await openPage(page, home)
			await page.goto(`${home.path}#install`)
			const install = page.locator("#install")
			await expect(install).toHaveCount(1)
			await expect(install).toBeInViewport()
			await expect(install.locator("[data-closing-demo]")).toBeVisible()
			// The page does not scroll sideways on the way there either.
			const overflow = await page.evaluate(() => ({
				client: document.documentElement.clientWidth,
				document: document.documentElement.scrollWidth,
			}))
			expect(overflow.document).toBeLessThanOrEqual(overflow.client)
		})
	})
}
