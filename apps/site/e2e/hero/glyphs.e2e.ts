import { expect, type Page, test } from "@playwright/test"
import { OPENJOT_PAGES, openPage } from "../pages"
import { textBoxes } from "./boxes"
import { glyphsHidden, HIDE_GLYPHS } from "./glyphs"

/**
 * The width the flake names. Below 48rem the nav links wait in the closed menu sheet, so the bar's text
 * sampled is the Language menu's summary, which keeps the nav link's colour and transition.
 */
const WIDE_PHONE = { width: 639, height: 900 } as const

/**
 * How many pixels in one CSS box stand out from the box's own ground by as much as the header text's
 * foreground does, read from a screenshot the way `measure` reads its ground: through the page's own
 * canvas, at the device scale factor. The ground is the box's top-left pixel, so the count holds on a
 * dark ground and on a light one.
 */
async function foregroundPixels(
	page: Page,
	png: Buffer,
	box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): Promise<number> {
	return page.evaluate(
		async ({ base64, box }) => {
			const linear = (channel: number): number =>
				channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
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
			const scaleX = canvas.width / window.innerWidth
			const scaleY = canvas.height / window.innerHeight
			const luminance = (index: number): number =>
				0.2126 * linear((data[index] ?? 0) / 255) +
				0.7152 * linear((data[index + 1] ?? 0) / 255) +
				0.0722 * linear((data[index + 2] ?? 0) / 255)
			const left = Math.floor(box.x * scaleX)
			const right = Math.ceil((box.x + box.width) * scaleX)
			const top = Math.floor(box.y * scaleY)
			const bottom = Math.ceil((box.y + box.height) * scaleY)
			const pixels: number[] = []
			for (let y = top; y < bottom; y += 1) {
				for (let x = left; x < right; x += 1) pixels.push((y * canvas.width + x) * 4)
			}
			const ground = luminance(pixels[0] ?? 0)
			return pixels.filter((index) => Math.abs(luminance(index) - ground) >= 0.9).length
		},
		{ base64: png.toString("base64"), box },
	)
}

test.use({ reducedMotion: "no-preference" })

test("the glyph hide resolves only after a slow colour transition has finished", async ({
	page,
}) => {
	const underTest = OPENJOT_PAGES.find((candidate) => candidate.language === "en")
	if (underTest === undefined) throw new Error("the Site has no English OpenJot page")
	await page.setViewportSize(WIDE_PHONE)
	await openPage(page, underTest)
	// A slow visitor transition: the hide must outwait it, never photograph it half-done.
	await page.addStyleTag({ content: "header * { transition: color 2s linear !important; }" })
	const boxes = await textBoxes(page)
	const link = page.locator("header.site-header details[data-header-menu]:has(a[lang]) > summary")
	const box = await link.boundingBox()
	if (box === null) throw new Error("the Language menu's summary has no box to sample")
	await page.addStyleTag({ content: HIDE_GLYPHS })
	expect(
		await link.evaluate((element) => getComputedStyle(element).color),
		"the slow transition is still mid-flight",
	).not.toBe("rgba(0, 0, 0, 0)")
	await glyphsHidden(page, boxes)
	expect(await link.evaluate((element) => getComputedStyle(element).color)).toBe("rgba(0, 0, 0, 0)")
	const bright = await foregroundPixels(page, await page.screenshot(), box)
	expect(bright, "no glyph pixels are left in the summary's box").toBe(0)
})
