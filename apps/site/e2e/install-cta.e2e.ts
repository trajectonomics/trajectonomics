import { expect, test } from "@playwright/test"
import { dictionaryFor } from "../src/lib/language/languages"
import { copiedLabel } from "./controls"
import { homeOf, openPage } from "./pages"
import { VIEWPORTS } from "./viewports"

for (const language of ["en", "th"] as const) {
	const home = homeOf(language)

	test.describe(`the install CTA on the ${home.name}`, () => {
		test("the closing section offers the live preview beside the CLI link", async ({ page }) => {
			await openPage(page, home)
			const dictionary = dictionaryFor(language)
			const demo = page.locator("[data-closing-demo]")
			await expect(demo).toBeVisible()
			await expect(demo).toHaveAttribute("href", "#demo")
			await expect(demo).toHaveText(dictionary.ctaDemoLink)
			const install = page.locator("[data-closing] .window-exit")
			await expect(install).toBeVisible()
			await expect(install).toHaveAttribute("href", "#install")
			await expect(install).toHaveText(dictionary.ctaInstallLink)
		})

		for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
			test(`a copy leaves the install window's two controls where they were (${viewportName})`, async ({
				page,
			}) => {
				await page.setViewportSize(viewport)
				await openPage(page, home)
				const button = page.locator("[data-copy-prompt]")
				const exit = page.locator("[data-install-window] .window-exit")
				await button.scrollIntoViewIfNeeded()
				const before = { button: await button.boundingBox(), exit: await exit.boundingBox() }

				await button.click()
				await expect(button).toHaveText(copiedLabel(language))
				expect(await button.boundingBox()).toEqual(before.button)
				expect(await exit.boundingBox()).toEqual(before.exit)

				await expect(button).toHaveText(dictionaryFor(language).copy, { timeout: 10_000 })
				expect(await exit.boundingBox()).toEqual(before.exit)
			})
		}
	})
}
