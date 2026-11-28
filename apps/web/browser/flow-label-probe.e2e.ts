import { expect, type Page, test } from "@playwright/test"
import { HIDE_AMOUNTS_ENABLED } from "../src/lib/view/preferences"
import { openDemo } from "./demo"
import { longFlowLabels, serveFlowLabels } from "./flow-labels"

/** The text the page's hidden probe holds: a string left there is readable by find-in-page. */
function probeText(page: Page): Promise<string> {
	return page.evaluate(() => document.querySelector("[data-flow-probe]")?.textContent ?? "")
}

/** The computed visibility of the probe's text, which keeps it out of find-in-page even while it is written. */
function probeVisibility(page: Page): Promise<string> {
	return page.evaluate(() => {
		const probe = document.querySelector("[data-flow-probe]")
		return probe === null ? "" : getComputedStyle(probe).visibility
	})
}

/** Whether the browser's own find-in-page finds a string in the page. */
function found(page: Page, words: string): Promise<boolean> {
	return page.evaluate((text) => {
		window.getSelection()?.removeAllRanges()
		return (window as unknown as { find: (words: string) => boolean }).find(text)
	}, words)
}

/** A viewing year other than the one shown, later in the range so another roll-up is drawn. */
async function otherYear(page: Page): Promise<string> {
	const year = page.locator("#viewing-year-select")
	const shown = await year.inputValue()
	const values = await year
		.locator("option")
		.evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
	const later = values.find((value) => Number(value) > Number(shown))
	const other = later ?? values.find((value) => value !== shown)
	if (other === undefined) throw new Error("the Demo has one year")
	return other
}

/** Two frames: one for the page to redraw its diagram, one for a measurement to be read. */
function frames(page: Page): Promise<unknown> {
	return page.evaluate(
		() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
	)
}

// The probe writes each string it measures into the page, then reads its width. Left there, a name or an
// amount it measured would still be found by find-in-page, and an amount the switch hides could be read
// from the probe. Emptying it after every measurement keeps both out of the page (#718).
test("the probe leaves no amount in the page while amounts are hidden", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await serveFlowLabels(page, await longFlowLabels(page))
	await openDemo(page, "/cash-flow/", { theme: "light" })

	// The year's own amount, read while it is shown: find-in-page must not find it once amounts are hidden.
	await page.locator("#viewing-year-select").selectOption(await otherYear(page))
	await frames(page)
	const amounts = await page.locator("[data-flow-amount]:visible").allTextContents()
	const amount = amounts.at(-1)
	expect(amount, "the year draws an amount").toBeDefined()

	// Hide amounts as the switch does, on the page already drawn: the page measures its masks through the probe.
	await page.evaluate(() => {
		localStorage.setItem("traj.hideAmounts", "1")
		window.dispatchEvent(new StorageEvent("storage"))
	})
	await frames(page)

	if (!HIDE_AMOUNTS_ENABLED) {
		// The switch is off (#927): a stored "1" is ignored, so the amount is still drawn and nothing is masked.
		await expect(page.locator("main")).not.toContainText("amount hidden")
		expect(
			await page.locator("[data-flow-amount]:visible").allTextContents(),
			"the amount is still drawn",
		).toContain(amount ?? "")
		return
	}

	const hiddenAmount = page.locator("main").getByText("amount hidden").first()
	await expect(hiddenAmount).toBeAttached()
	await page.locator("#viewing-year-select").selectOption(await otherYear(page))
	await frames(page)
	await expect(hiddenAmount).toBeAttached()
	expect(await probeText(page), "the probe is empty").toBe("")
	expect(await probeVisibility(page), "the probe is hidden").toBe("hidden")
	expect(await found(page, amount ?? ""), "find-in-page finds no hidden amount").toBe(false)
})
