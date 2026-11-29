import { expect, type Page, test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The chance focus's "how" disclosure: one button beside the figure, the CLI's facts inside, and the
// same words on paper. It sits beside the hidden visual, so a screen reader reaches it by its name.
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

test("the info tip sits outside the focus point's hidden picture, so a screen reader reaches it", async ({
	page,
}) => {
	await openDemo(page, "/chance/", { theme: "light" })
	await expect(page.getByRole("button", { name: "How the chance is worked out" })).toBeVisible()
	await expect(page.locator(`[aria-hidden="true"] ${HOW}`)).toHaveCount(0)
})

test("at 360px every tip opens inside the screen, and a press on its text keeps it open", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 760 })
	await openDemo(page, "/chance/", { theme: "light" })
	for (const name of ["How the chance is worked out", /(About|Where to see) every future/]) {
		await page.getByRole("button", { name }).click()
		const body = page.locator("[data-info-tip-body]")
		await expect(body).toBeVisible()
		const box = await body.boundingBox()
		expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 360).toBe(true)
		await body.click({ position: { x: 20, y: 20 } })
		await expect(body).toBeVisible()
		await page.keyboard.press("Escape")
		await expect(body).toHaveCount(0)
	}
})
