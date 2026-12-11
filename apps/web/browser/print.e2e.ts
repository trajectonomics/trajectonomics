import { readFileSync } from "node:fs"
import { expect, type Page, test } from "@playwright/test"
import { contrast, readInk } from "./colour"
import { openDemo, SCREENSHOTS } from "./demo"
import { measureOverflow } from "./fit"

// Print media on the pages a person prints (#373). The page asks for A4 landscape with 12mm margins
// (`@page` in src/styles/base.css), so the paper holds 273mm: 1032 CSS px. A table must fit it with no
// scroll box, and the light screen must print black on white. A semantic colour (a warning's orange) keeps
// its own ink, so text is checked for contrast on its own background instead.
const PRINTED = ["/", "/reports/", "/projection/years/", "/cash-flow/", "/net-worth/"] as const
const A4_LANDSCAPE_CONTENT_PX = Math.floor(((297 - 2 * 12) / 25.4) * 96)
/** WCAG's floor for large text and graphics, a deliberately low bar: a screen's light grey on white is near 1. */
const MIN_CONTRAST = 3

/** The light Theme's own CSS, which the app loads: no surface fill of it may reach paper. */
const LIGHT_CSS = readFileSync(
	new URL("../../../packages/brand/dist/current/light.css", import.meta.url),
	"utf8",
)

/**
 * The light screen's surface fills, as `rgb(r, g, b)`, read from the Theme's own tokens. The card is left
 * out: it is white on the light screen, and the print palette prints a card white too, by its own choice.
 */
const LIGHT_SURFACES = [
	"background",
	"popover",
	"secondary",
	"muted",
	"accent-soft",
	"success-soft",
	"warning-soft",
	"info-soft",
].map((name) => {
	const hex = LIGHT_CSS.match(new RegExp(`--ds-color-${name}:\\s*#([0-9a-f]{6});`))?.[1]
	if (hex === undefined) throw new Error(`the light Theme states no --ds-color-${name}`)
	const [r, g, b] = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
	return `rgb(${r}, ${g}, ${b})`
})

/** The text that would print with too little contrast against what is behind it, in words. */
async function faintText(page: Page): Promise<string[]> {
	return (await readInk(page))
		.filter((ink) => contrast(ink.text, ink.behind) < MIN_CONTRAST)
		.map((ink) => `${ink.label} rgb(${ink.text}) on rgb(${ink.behind})`)
}

for (const path of PRINTED) {
	test(`${path} prints on A4 in black on white`, async ({ page }) => {
		await openDemo(page, path)
		await page.emulateMedia({ media: "print" })
		await page.setViewportSize({ width: A4_LANDSCAPE_CONTENT_PX, height: 800 })
		const name = path === "/" ? "home" : path.replaceAll("/", "")
		await page.screenshot({ path: `${SCREENSHOTS}/print/${name}.png`, fullPage: true })

		// The page opens with the plan, the As-of date and the terms.
		await expect(page.locator("[data-print-header]")).toBeVisible()

		// Nothing sticks out of the paper: not a table, and not the page.
		const fit = await measureOverflow(page, false)
		expect(fit.tables, "tables wider than the paper").toEqual([])
		expect(fit.scrollWidth, "the printed width").toBeLessThanOrEqual(fit.innerWidth)

		// Black on white, from the light screen.
		const ground = await page.evaluate(() => ({
			html: getComputedStyle(document.documentElement).backgroundColor,
			body: getComputedStyle(document.body).backgroundColor,
			text: getComputedStyle(document.body).color,
		}))
		expect(ground).toEqual({
			html: "rgb(255, 255, 255)",
			body: "rgb(255, 255, 255)",
			text: "rgb(0, 0, 0)",
		})
		expect(await faintText(page), "text too faint to read on paper").toEqual([])

		// The mascot and the page's icon tile are decoration for the screen, never for paper.
		const decorations = page.locator("[data-mascot], [data-page-icon]")
		expect(await decorations.count(), "a mascot or page icon on the page").toBeGreaterThan(0)
		for (const decoration of await decorations.all()) await expect(decoration).toBeHidden()

		// No surface keeps a screen fill: no element prints on one of the light Theme's screen surface tokens.
		const grounds = await page.evaluate(() =>
			[...document.querySelectorAll("html, body, body *")]
				.filter((element) => !(element instanceof SVGElement))
				.map((element) => getComputedStyle(element).backgroundColor),
		)
		expect(
			grounds.filter((ground) => LIGHT_SURFACES.includes(ground)),
			"a screen fill on paper",
		).toEqual([])
	})
}

test("a closed Details prints its contents, so the paper keeps the commands and the hashes", async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem("traj.showCommands", "1"))
	await openDemo(page, "/projection/years/")
	await page.emulateMedia({ media: "print" })
	const details = page.locator("details[data-provenance]").first()
	await expect(details.locator("summary")).toHaveText("Details")
	const content = await details.evaluate(
		(element) => getComputedStyle(element, "::details-content").contentVisibility,
	)
	expect(content, "a closed Details' content on paper").toBe("visible")
	const command = details.locator("pre").first()
	expect(
		await command.evaluate((element) => element.getBoundingClientRect().height),
	).toBeGreaterThan(0)
})

test("any other closed disclosure stays closed on paper, so a long table does not print", async ({
	page,
}) => {
	await openDemo(page, "/net-worth/")
	await page.emulateMedia({ media: "print" })
	const table = page.locator("details:not([data-provenance])", {
		hasText: "Month-end figures as a table",
	})
	await expect(table).toHaveCount(1)
	const content = await table.evaluate(
		(element) => getComputedStyle(element, "::details-content").contentVisibility,
	)
	expect(content, "a closed table disclosure on paper").not.toBe("visible")
})
