import { expect, test } from "@playwright/test"
import { signUp } from "./people"

/**
 * The provider hands an app's own scheme back to the browser, and Chrome will not open it from
 * script without a tap. The welcome page must then show the link the person can tap. The provider
 * is mocked here: the page only reads `sig`, `client_id` and a future `exp`, and the continue
 * answer is the native URL the app's redirect carries.
 */
const NATIVE_URL = "com.trajectonomics.openjot:/oauth/callback?code=x&state=y"

test("the welcome page shows a tap-to-open link when the provider hands back to the app", async ({
	page,
}) => {
	await signUp(page)
	await page.route("**/api/auth/oauth2/continue", (route) =>
		route.fulfill({ contentType: "application/json", body: JSON.stringify({ url: NATIVE_URL }) }),
	)
	const exp = Math.floor(Date.now() / 1_000) + 600
	await page.goto(`/welcome/?client_id=openjot&sig=e2e-signature&exp=${exp}`)
	await page.getByRole("button", { name: "Continue", exact: true }).click()

	await expect(page.getByRole("heading", { name: "Back to OpenJot" })).toBeVisible()
	await expect(page.getByText("Tap to finish signing in.")).toBeVisible()
	await expect(page.getByRole("link", { name: "Open OpenJot" })).toHaveAttribute("href", NATIVE_URL)
})
