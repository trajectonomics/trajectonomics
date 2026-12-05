import { expect, type Page, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import {
	OPENJOT_TESTER_GROUP_URL,
	OPENJOT_TESTER_OPT_IN_URL,
	OPENJOT_TESTERS_URL,
} from "../src/lib/site/openjot"
import { OPENJOT_PAGES, openPage } from "./pages"

// These checks only navigate to the page and its fragments. They never submit the form, so no test
// POSTs to the live Worker or writes an email to D1.

const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")
const DICTIONARY = openJotDictionaryFor("en")

/** The thanks state's two controls, stacked or side by side, and whether the page scrolls sideways. */
async function thanksLayout(page: Page) {
	return page.evaluate(() => {
		const links = [...document.querySelectorAll("#tester-thanks .openjot-tester-actions a")]
		return {
			boxes: links.map((element) => {
				const { left, right, top, bottom } = element.getBoundingClientRect()
				return { left, right, top, bottom }
			}),
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth,
		}
	})
}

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

test("the two links stay hidden until the thanks state is the target", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	const thanks = page.locator("#tester-thanks")
	const group = thanks.getByRole("link", { name: DICTIONARY.testerGroupLink, exact: true })
	const optIn = thanks.getByRole("link", { name: DICTIONARY.testerOptInLink, exact: true })
	await expect(group).toBeHidden()
	await expect(optIn).toBeHidden()
	await page.goto("/openjot/#tester-thanks")
	await expect(group).toBeVisible()
	await expect(group).toHaveAttribute("href", OPENJOT_TESTER_GROUP_URL)
	await expect(optIn).toBeVisible()
	await expect(optIn).toHaveAttribute("href", OPENJOT_TESTER_OPT_IN_URL)
	await expect(thanks.locator(".openjot-tester-same-account")).toHaveText(
		DICTIONARY.testerSameAccount,
	)
})

test("the thanks state stacks at 360 px and sits side by side at 1280 px", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	for (const [width, beside] of [
		[360, false],
		[1280, true],
	] as const) {
		await page.setViewportSize({ width, height: 800 })
		await page.goto("/openjot/#tester-thanks")
		const { boxes, scrollWidth, clientWidth } = await thanksLayout(page)
		expect(boxes).toHaveLength(2)
		if (beside) {
			expect(boxes[1]?.left, "the Play opt-in sits beside the group").toBeGreaterThanOrEqual(
				(boxes[0]?.right ?? 0) - 1,
			)
		} else {
			expect(boxes[1]?.top, "the Play opt-in sits under the group").toBeGreaterThanOrEqual(
				(boxes[0]?.bottom ?? 0) - 1,
			)
		}
		expect(scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(clientWidth + 1)
	}
})

for (const [name, textSelector, message, formVisible] of [
	["tester-thanks", "#tester-thanks .openjot-tester-thanks-text", DICTIONARY.testerThanks, false],
	["tester-error", "#tester-error", DICTIONARY.testerError, true],
] as const) {
	test(`visiting #${name} shows its message without scrolling and ${formVisible ? "keeps" : "hides"} the form`, async ({
		page,
	}) => {
		await openPage(page, ENGLISH_OPENJOT)
		await page.goto(`/openjot/#${name}`)
		const result = page.locator(`#${name}`)
		await expect(result).toBeVisible()
		await expect(page.locator(textSelector)).toHaveText(message)
		await expect(result).toBeInViewport()
		const form = page.locator("#testers form")
		if (formVisible) await expect(form).toBeVisible()
		else await expect(form).toBeHidden()
	})
}
