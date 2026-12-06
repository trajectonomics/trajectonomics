import { expect, test } from "@playwright/test"
import { answerConsent, consentState, signUp } from "./people"

test("the sign-in page offers LINE first, then Google, GitHub and the passkey", async ({
	page,
}) => {
	await page.goto("/sign-in/")
	// The local run has no country, so the page treats the visitor as in Thailand (ADR 0007).
	const buttons = page.locator(".button-stack button")
	await expect(buttons).toHaveText([
		"Continue with LINE",
		"Continue with Google",
		"Continue with GitHub",
		"Sign in with a passkey",
	])
	await expect(buttons.first()).toHaveClass(/button-primary/)
	for (const index of [1, 2, 3]) {
		await expect(buttons.nth(index)).toHaveClass(/button-secondary/)
	}
	await expect(page.getByRole("button", { name: "More ways to sign in" })).toHaveCount(0)
	// The footer carries Privacy and Terms once; the card does not repeat them.
	await expect(page.getByRole("link", { name: "Privacy" })).toHaveCount(1)
	await expect(page.getByRole("link", { name: "Terms" })).toHaveCount(1)
	await expect(page.locator("footer").getByRole("link", { name: "Privacy" })).toHaveAttribute(
		"href",
		"/privacy/",
	)
	await expect(page.locator("footer").getByRole("link", { name: "Terms" })).toHaveAttribute(
		"href",
		"/terms/",
	)
	// The header names the page, not "Account" everywhere.
	await expect(page.locator(".ds-marker")).toHaveText("Sign in")
})

test("OpenJot's page keeps LINE and Google, and More reveals GitHub and the passkey", async ({
	page,
}) => {
	await page.goto("/sign-in/?client_id=openjot")
	const buttons = page.locator(".button-stack button")
	await expect(buttons).toHaveText([
		"Continue with LINE",
		"Continue with Google",
		"More ways to sign in",
	])
	await expect(buttons.first()).toHaveClass(/button-primary/)
	await expect(buttons.nth(1)).toHaveClass(/button-secondary/)
	const more = page.getByRole("button", { name: "More ways to sign in" })
	await expect(more).toHaveAttribute("aria-expanded", "false")
	await expect(page.getByRole("button", { name: "Continue with GitHub" })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toHaveCount(0)

	await more.click()
	await expect(more).toHaveAttribute("aria-expanded", "true")
	await expect(buttons).toHaveText([
		"Continue with LINE",
		"Continue with Google",
		"More ways to sign in",
		"Continue with GitHub",
		"Sign in with a passkey",
	])
})

test("a visitor outside Thailand finds LINE under More", async ({ page }) => {
	await page.setExtraHTTPHeaders({ "cf-ipcountry": "US" })
	await page.goto("/sign-in/")
	const buttons = page.locator(".button-stack button")
	await expect(buttons).toHaveText([
		"Continue with Google",
		"Continue with GitHub",
		"Sign in with a passkey",
		"More ways to sign in",
	])
	await page.getByRole("button", { name: "More ways to sign in" }).click()
	await expect(page.getByRole("button", { name: "Continue with LINE" })).toHaveCount(1)
})

test("the first sign-in asks once and records optedIn false by default", async ({ page }) => {
	const user = await signUp(page)
	await page.goto("/account/")
	await page.waitForURL(/\/welcome\//)
	await expect(page.getByRole("checkbox")).not.toBeChecked()
	await page.getByRole("button", { name: "Continue" }).click()
	await page.waitForURL(/\/account\/$/)
	await expect(page.getByRole("heading", { name: user.name })).toBeVisible()
	expect(await consentState(page)).toEqual({
		optedIn: false,
		source: "first-sign-in",
		language: "en",
	})
})

test("the root sends a signed-out person to sign in and a signed-in person to the account", async ({
	page,
}) => {
	await page.goto("/")
	await page.waitForURL(/\/sign-in\/$/)
	await signUp(page)
	await answerConsent(page)
	await page.goto("/")
	await page.waitForURL(/\/account\/$/)
	await page.getByRole("switch", { name: "Email updates" }).waitFor()
})
