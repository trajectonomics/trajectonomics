import { expect, type Page, test } from "@playwright/test"
import { homeOf, openPage, PAGES_UNDER_TEST } from "./pages"
import { VIEWPORTS } from "./viewports"

/** The English product pages that carry the hero: the home, OpenJot and Sync. */
const HERO_PAGES = PAGES_UNDER_TEST.filter(
	(underTest) => underTest.language === "en" && underTest.status === 200,
)

/** The phone the legibility check uses, narrower than the committed baseline's phone (ADR 0021). */
const PHONE = { width: 360, height: 800 } as const

/** The 95th percentile of the relative luminance of a PNG's pixels, read by the page's own canvas. */
async function luminance(page: Page, png: Buffer): Promise<number> {
	return page.evaluate(async (base64) => {
		const image = new Image()
		image.src = `data:image/png;base64,${base64}`
		await image.decode()
		const canvas = document.createElement("canvas")
		canvas.width = image.width
		canvas.height = image.height
		const context = canvas.getContext("2d")
		if (context === null) throw new Error("the page has no 2d context")
		context.drawImage(image, 0, 0)
		const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
		const linear = (channel: number) =>
			channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
		const values: number[] = []
		for (let index = 0; index < data.length; index += 4) {
			const red = linear((data[index] ?? 0) / 255)
			const green = linear((data[index + 1] ?? 0) / 255)
			const blue = linear((data[index + 2] ?? 0) / 255)
			values.push(0.2126 * red + 0.7152 * green + 0.0722 * blue)
		}
		values.sort((left, right) => left - right)
		return values[Math.floor(values.length * 0.95)] ?? 0
	}, png.toString("base64"))
}

test.describe("the hero ground, when the visitor asks for less motion", () => {
	test.use({ reducedMotion: "reduce" })

	for (const underTest of HERO_PAGES) {
		test(`${underTest.name}: draws one frame, or keeps the CSS fallback`, async ({ page }) => {
			await openPage(page, underTest)
			const canvas = page.locator("[data-hero-ground]")
			await expect(canvas).toHaveCount(1)
			if ((await canvas.getAttribute("data-ready")) !== null) return
			const background = await page
				.locator(".hero-ground")
				.evaluate((element) => getComputedStyle(element).backgroundImage)
			expect(background).toContain("linear-gradient")
		})
	}
})

test.describe("the hero ground behind the headline", () => {
	test.use({ reducedMotion: "reduce" })

	for (const [name, viewport] of Object.entries({ phone: PHONE, desktop: VIEWPORTS.desktop })) {
		for (const underTest of HERO_PAGES) {
			test(`${underTest.name} at ${name}: stays dark enough for #fafafa text`, async ({ page }) => {
				await page.setViewportSize(viewport)
				await openPage(page, underTest)
				await page.addStyleTag({ content: ".hero-rise { visibility: hidden }" })
				const headline = page.locator("[data-hero-headline]")
				const box = await headline.boundingBox()
				if (box === null) throw new Error("the hero rendered no headline")
				const png = await page.screenshot({ clip: box })
				expect(await luminance(page, png)).toBeLessThanOrEqual(0.17)
			})
		}
	}
})

test.describe("the hero ground's click swirl, with motion allowed", () => {
	test.use({ reducedMotion: "no-preference" })

	test("a click on the ground swirls without navigating or throwing", async ({ page }) => {
		const errors: string[] = []
		page.on("pageerror", (error) => errors.push(error.message))
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text())
		})
		await openPage(page, homeOf("en"))
		const before = page.url()
		await page.mouse.click(40, 400)
		await page.waitForTimeout(300)
		expect(page.url()).toBe(before)
		expect(errors).toEqual([])
	})

	test("a click on the hero's link still follows it", async ({ page }) => {
		await openPage(page, homeOf("en"))
		await page.locator("a.window-exit[href='#install']").first().click()
		await expect(page).toHaveURL(/#install$/)
	})
})
