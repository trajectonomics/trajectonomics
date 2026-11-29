import { expect, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import { OPENJOT_TESTERS_URL } from "../src/lib/site/openjot"
import { OPENJOT_PAGES, openPage } from "./pages"

// These checks only navigate to the page and its fragments. They never submit the form, so no test
// POSTs to the live Worker or writes an email to D1.

const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")
const DICTIONARY = openJotDictionaryFor("en")

test("the sign-up is a plain POST to the Worker with a required email", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	const form = page.locator("#testers form")
	await expect(form).toHaveAttribute("method", "post")
	await expect(form).toHaveAttribute("action", OPENJOT_TESTERS_URL)
	const email = form.locator('input[name="email"]')
	await expect(email).toHaveAttribute("type", "email")
	await expect(email).toHaveAttribute("required", "")
	await expect(email).toHaveAttribute("maxlength", "254")
	await expect(email).toBeVisible()
	await expect(form.locator('input[name="lang"]')).toHaveAttribute("value", "en")
	await expect(form.locator('input[name="oj_hp_7"]')).toHaveAttribute("tabindex", "-1")
	await expect(form.getByRole("button", { name: DICTIONARY.testerButton })).toBeVisible()
})

test("the hero's third action lands on the sign-up section", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	const link = page.locator('.openjot-actions a[href="#testers"]')
	await expect(link).toHaveCount(1)
	await expect(link).toHaveText(DICTIONARY.testerHeroLink)
})

for (const [name, message, formVisible] of [
	["tester-thanks", DICTIONARY.testerThanks, false],
	["tester-error", DICTIONARY.testerError, true],
] as const) {
	test(`visiting #${name} shows its message without scrolling and ${formVisible ? "keeps" : "hides"} the form`, async ({
		page,
	}) => {
		await openPage(page, ENGLISH_OPENJOT)
		await page.goto(`/openjot/#${name}`)
		const result = page.locator(`#${name}`)
		await expect(result).toBeVisible()
		await expect(result).toHaveText(message)
		await expect(result).toBeInViewport()
		const form = page.locator("#testers form")
		if (formVisible) await expect(form).toBeVisible()
		else await expect(form).toBeHidden()
	})
}
