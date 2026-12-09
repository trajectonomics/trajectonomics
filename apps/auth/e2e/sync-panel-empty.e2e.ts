import { expect, test } from "@playwright/test"
import { answerConsent, signUp } from "./people"

/** An account with no sync spaces, which the relay answers as an empty list (ADR 0008 §7). */
test("an account with no spaces is told sync is not set up yet", async ({ page }) => {
	const user = await signUp(page)
	await answerConsent(page)
	await page.route("**/api/auth/account/sync", (route) =>
		route.fulfill({ json: { available: true, accountId: user.id, spaces: [] } }),
	)
	await page.goto("/account/")
	await expect(page.locator("#sync")).toContainText("Sync is not set up yet.")
})

test("the Thai account page says sync is not set up yet in Thai", async ({ page }) => {
	const user = await signUp(page)
	await answerConsent(page)
	await page.route("**/api/auth/account/sync", (route) =>
		route.fulfill({ json: { available: true, accountId: user.id, spaces: [] } }),
	)
	await page.goto("/th/account/")
	await expect(page.locator("#sync")).toContainText("ยังไม่ได้ตั้งค่าซิงค์")
})
