import { expect, test } from "@playwright/test"
import { measureOverflow } from "./fit"
import { openHosted } from "./hosted"

// The demo note (web #698) — sentence plus install-link row (#1655) — is one row on a desktop, at most
// two on a phone, and never widens the page. Both rows count: measuring only the <p> would re-scope the
// rule now that the link is its own flex item.
const HEIGHT_PX = 800

for (const [width, lines] of [
	[1280, 1],
	[360, 2],
] as const) {
	test(`hosted: the demo note is at most ${lines} line(s) at ${width}px, and the page does not scroll sideways`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: HEIGHT_PX })
		await openHosted(page, "/")
		const note = page.getByRole("note", { name: "About this demo" })
		await expect(note).toBeVisible()
		const measured = await note.evaluate((element) => {
			const paragraph = element.querySelector("p")
			const link = element.querySelector("a")
			if (paragraph === null || link === null) return 0
			const range = document.createRange()
			range.selectNodeContents(paragraph)
			const rects = [...range.getClientRects()].filter((rect) => rect.height > 0)
			rects.push(link.getBoundingClientRect())
			// Rows are vertical bands: flex centring offsets tops within one row, so cluster by overlap.
			rects.sort((a, b) => a.top - b.top)
			let rows = 0
			let rowBottom = 0
			for (const rect of rects) {
				if (rect.top >= rowBottom) rows += 1
				rowBottom = Math.max(rowBottom, rect.bottom)
			}
			return rows
		})
		expect(measured).toBeGreaterThan(0)
		expect(measured).toBeLessThanOrEqual(lines)
		const fit = await measureOverflow(page, true)
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
	})
}

test("hosted: the install link is on the first phone screen and points at the install window", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: HEIGHT_PX })
	await openHosted(page, "/")
	const link = page.getByRole("link", {
		name: "Get OpenRetire — free, on your computer",
		exact: true,
	})
	expect(await link.count(), "install links in the notice").toBe(1)
	await expect(link).toBeVisible()
	expect(await link.getAttribute("href")).toBe("https://trajectonomics.com/openretire/#install")
	const box = await link.boundingBox()
	if (box === null) throw new Error("the install link has no box on the first screen")
	expect(box.y, "the install link's top").toBeGreaterThanOrEqual(0)
	expect(box.y + box.height, "the install link's bottom").toBeLessThanOrEqual(HEIGHT_PX)
	expect(box.x + box.width, "the install link's right edge").toBeLessThanOrEqual(360)
})
