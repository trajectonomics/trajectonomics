import { expect, type Page, test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The chance focus's "how" disclosure: one button beside the figure, the CLI's facts inside, and the
// same words on paper. The focus visual is aria-hidden, so the button is named by its attribute here.
const HOW = 'button[data-info-tip][aria-label="How the chance is worked out"]'

interface ChanceSnapshot {
	reads: { chance: { base: { data: { definition: { seed: string } } } } }
}

async function demoSeed(page: Page): Promise<string> {
	const response = await page.request.get("/demo/snapshot.json")
	expect(response.ok()).toBe(true)
	const snapshot = (await response.json()) as ChanceSnapshot
	return snapshot.reads.chance.base.data.definition.seed
}

/** The page's own horizontal fit, and the tables that stick out of it. */
async function overflowProblems(page: Page): Promise<string[]> {
	const fit = await measureOverflow(page, true)
	return [
		...(fit.scrollWidth > fit.innerWidth
			? [`the page is ${fit.scrollWidth}px wide in ${fit.innerWidth}px`]
			: []),
		...fit.tables,
	]
}

for (const width of [360, 1280]) {
	for (const theme of THEMES) {
		test(`the chance "how" tip opens, names the seed and gives focus back at ${width}px in ${theme}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 })
			await openDemo(page, "/chance/", { theme })
			const button = page.locator(HOW)
			await expect(button).toHaveAttribute("aria-expanded", "false")

			await button.click()
			await expect(button).toHaveAttribute("aria-expanded", "true")
			const body = page.locator("[data-info-tip-body]").first()
			await expect(body).toBeVisible()
			await expect(body).toContainText(`from seed ${await demoSeed(page)},`)
			await expect(body).toContainText("market paths")
			await expect(body).toContainText("Return model")

			await page.keyboard.press("Escape")
			await expect(button).toHaveAttribute("aria-expanded", "false")
			await expect(button).toBeFocused()
			if (width === 360) expect(await overflowProblems(page)).toEqual([])
		})
	}
}
