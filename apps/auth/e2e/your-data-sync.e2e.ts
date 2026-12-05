import { expect, test } from "@playwright/test"
import { signUp } from "./people"

/**
 * OpenJot's other-phone banner opens `/account/#sync` (ADR 0008 §3). The fragment must survive the
 * guard's detours, and the page must land on the Sync card below the sticky header.
 */
test("OpenJot's #sync address survives sign-in and lands on the Sync card", async ({ page }) => {
	// Signed out: the guard carries the fragment to the sign-in page in `next`, which Better Auth
	// accepts as a relative callbackURL. (The provider round trip itself is not driven here.)
	await page.goto("/account/#sync")
	await expect(page).toHaveURL(/\/sign-in\/\?next=%2Faccount%2F%23sync$/)

	// Signed in with no answer yet: the guard sends the person to the first-sign-in question, still
	// carrying the fragment, and answering it follows `next` back to the Sync card.
	await signUp(page)
	await page.goto("/account/#sync")
	await expect(page).toHaveURL(/\/welcome\/\?next=%2Faccount%2F%23sync$/)
	await page.getByRole("button", { name: "Continue" }).click()
	await expect(page).toHaveURL(/\/account\/#sync$/)
	// The sections paint after the browser looked for the fragment; the page follows it itself.
	await expect(page.locator("#sync")).toBeInViewport()
	await expect(page.locator("#sync")).toBeFocused()
	// In view is not enough: the heading must clear the sticky header instead of sitting under it.
	await expect
		.poll(async () => {
			const header = await page.locator(".auth-header").boundingBox()
			const heading = await page.locator("#sync-heading").boundingBox()
			if (header === null || heading === null) return Number.NEGATIVE_INFINITY
			return heading.y - (header.y + header.height)
		})
		.toBeGreaterThanOrEqual(0)
})
