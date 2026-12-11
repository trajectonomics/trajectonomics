import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"
import { lacksPortalSlash } from "../src/lib/docs-links"
import { TABS, tabUrl } from "../src/lib/tabs"
import { openPageTitle, openSearch, otherTab, searchTerm } from "./docs-portal"
import { expect, test } from "./fixtures"
import { TEST_VIEWPORT_HEIGHT_PX, TEST_WIDTHS_PX } from "./viewports"

const [operatorTab] = TABS

test("searching for a Tab's term finds its page and opens it", async ({ page }) => {
	await page.goto(tabUrl(otherTab(operatorTab)))
	const startTitle = await openPageTitle(page)

	await openSearch(page)
	await page.getByRole("combobox", { name: "Search" }).fill(searchTerm(operatorTab))

	const result = page.getByRole("option").filter({ hasText: operatorTab.title }).first()
	await expect(result).toBeVisible()
	const requested: string[] = []
	page.on("request", (request) => requested.push(new URL(request.url()).pathname))
	await result.click()

	await expect(page).toHaveURL(tabUrl(operatorTab))
	// The search index keeps slashless page URLs; the click must still go straight to the page,
	// not through the 307 a slashless path answers with (trajectonomics#46).
	expect(requested.filter(lacksPortalSlash)).toEqual([])
	await expect.poll(() => openPageTitle(page)).not.toBe(startTitle)
})

test("search with no results offers the next step", async ({ page }) => {
	await page.goto(tabUrl(otherTab(operatorTab)))
	await openSearch(page)
	await page.getByRole("combobox", { name: "Search" }).fill("zzqqxx-no-such-term")

	const empty = page.getByRole("status").filter({ hasText: "No results found" })
	await expect(empty).toBeVisible()
	await expect(empty).toContainText("Try “install”")
	const quickstart = empty.getByRole("link", { name: "Quickstart" })
	await expect(quickstart).toHaveAttribute("href", tabUrl(operatorTab))
	await quickstart.click()
	await expect(page).toHaveURL(tabUrl(operatorTab))
})

/** Wait until the dialog's own transitions have finished, so axe reads the colours it settles on. */
async function waitForDialogToSettle(page: Page): Promise<void> {
	await page.waitForFunction(() => {
		const dialog = document.querySelector('[role="dialog"]')
		if (dialog === null) return false
		return dialog
			.getAnimations({ subtree: true })
			.every(
				(animation) =>
					animation.playState !== "running" ||
					animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
			)
	})
}

/** The colour-contrast violations the open dialog has now, each named by the result it is in. */
async function dialogContrastViolations(page: Page, result: number): Promise<string[]> {
	await waitForDialogToSettle(page)
	const axe = await new AxeBuilder({ page })
		.include('[role="dialog"]')
		.withRules(["color-contrast"])
		.analyze()
	return axe.violations.map((violation) => {
		const targets = violation.nodes.map((node) => node.target.join(" ")).join(", ")
		return `result ${result} (${violation.id}): ${targets}`
	})
}

/**
 * Highlight every result in turn with ArrowDown, and list the colour-contrast violations the open
 * dialog has while each one is highlighted. The highlighted result takes the selected ground, so its
 * breadcrumb, heading and body text must each read at 4.5:1 there (trajectonomics#1502).
 */
async function contrastViolationsPerResult(page: Page): Promise<string[]> {
	const results = page.getByRole("option")
	const violations: string[] = []
	const count = await results.count()
	for (let index = 0; index < count; index += 1) {
		if (index > 0) await page.keyboard.press("ArrowDown")
		await expect(results.nth(index)).toHaveAttribute("aria-selected", "true")
		violations.push(...(await dialogContrastViolations(page, index + 1)))
	}
	return violations
}

for (const width of TEST_WIDTHS_PX) {
	test(`the highlighted search result reads at 4.5:1 at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: TEST_VIEWPORT_HEIGHT_PX })
		await page.goto(tabUrl(operatorTab))
		await openSearch(page)
		await page.getByRole("combobox", { name: "Search" }).fill(searchTerm(operatorTab))

		// The first result is highlighted as soon as the results arrive, and a query with no
		// results would fail here rather than pass an empty sweep.
		await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
		expect(
			await contrastViolationsPerResult(page),
			"every highlighted search result passes colour contrast",
		).toEqual([])
	})
}

// Table cells were already light on the accent fill, so contrast alone cannot fail here; the row's
// ground and ring are what pin the fix to table rows too.
test("a highlighted table row of search results reads at 4.5:1", async ({ page }) => {
	await page.goto(tabUrl(operatorTab))
	await openSearch(page)
	await page.getByRole("combobox", { name: "Search" }).fill("balance")

	// A table's rows sit among the list's other results, so ArrowDown walks down to the first one.
	const results = page.getByRole("option")
	await expect(results.first()).toHaveAttribute("aria-selected", "true")
	const row = await results.evaluateAll((options) =>
		options.findIndex((option) => option.className.includes("col-span-full")),
	)
	expect(row, "the search for balance returns a table row").not.toBe(-1)
	for (let step = 0; step < row; step += 1) await page.keyboard.press("ArrowDown")
	await expect(results.nth(row)).toHaveAttribute("aria-selected", "true")
	await expect(results.nth(row)).toHaveCSS("background-color", "rgb(243, 238, 227)")
	await expect(results.nth(row)).toHaveCSS("outline-style", "solid")
	expect(
		await dialogContrastViolations(page, row + 1),
		"the highlighted table row passes colour contrast",
	).toEqual([])
})
