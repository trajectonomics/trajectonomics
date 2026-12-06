import { expect, test } from "@playwright/test"
import { BASE_URL } from "./base-url"

test("the LINE button goes to LINE's consent page with the platform host's callback", async ({
	page,
}) => {
	await page.goto("/sign-in/")
	// Access LINE's page is stood in for, so no check ever reaches LINE itself.
	let authorization: URL | undefined
	await page.route("https://access.line.me/**", async (route) => {
		authorization = new URL(route.request().url())
		await route.fulfill({
			contentType: "text/html",
			body: "<!doctype html><title>LINE</title>",
		})
	})
	const sent = page.waitForRequest((request) => request.url().endsWith("/api/auth/sign-in/social"))
	await page.getByRole("button", { name: "Continue with LINE" }).click()
	const body = (await sent).postDataJSON() as { provider?: string }
	expect(body.provider).toBe("line-th")
	await page.waitForURL("https://access.line.me/**")

	expect(authorization?.origin).toBe("https://access.line.me")
	expect(authorization?.pathname).toBe("/oauth2/v2.1/authorize")
	expect(authorization?.searchParams.get("client_id")).toBe("e2e-placeholder-line-th-client-id")
	expect(authorization?.searchParams.get("redirect_uri")).toBe(
		`${BASE_URL}/api/auth/callback/line-th`,
	)
	expect(authorization?.searchParams.get("scope")).toBe("openid profile email")
	expect(authorization?.searchParams.get("state")).not.toBeNull()
})

test("a sign-in page is written for the visitor and never cached", async ({ request }) => {
	// The Worker writes the visitor's country and the LINE state onto `<html>`, so no cache may keep
	// one person's answer for another (ADR 0007).
	const response = await request.get("/sign-in/", { headers: { "accept-language": "en" } })
	expect(response.status()).toBe(200)
	expect(response.headers()["cache-control"]).toBe("no-store")
	const html = await response.text()
	expect(html).toContain('data-sign-in-line="on"')
	// The served markup, before any script runs, never says Coming soon: the island adds it only
	// after it reads the attributes, so no visitor sees it flash in where LINE works or is hidden.
	expect(html).not.toContain("badge-soon")
	const thai = await (await request.get("/th/sign-in/")).text()
	expect(thai).not.toContain("badge-soon")
})

for (const [signIn, search, words] of [
	[
		"/sign-in/",
		"?error=email_not_found",
		"LINE didn't share your email. Allow email for Trajectonomics in LINE, or sign in another way.",
	],
	[
		"/sign-in/",
		"?error=1&error=email_not_found",
		"LINE didn't share your email. Allow email for Trajectonomics in LINE, or sign in another way.",
	],
	[
		"/th/sign-in/",
		"?error=email_not_found",
		"LINE ไม่ได้แชร์อีเมลของคุณ อนุญาตให้ Trajectonomics เห็นอีเมลใน LINE หรือเข้าสู่ระบบด้วยวิธีอื่น",
	],
	[
		"/th/sign-in/",
		"?error=1&error=email_not_found",
		"LINE ไม่ได้แชร์อีเมลของคุณ อนุญาตให้ Trajectonomics เห็นอีเมลใน LINE หรือเข้าสู่ระบบด้วยวิธีอื่น",
	],
] as const) {
	test(`${signIn}${search} names the LINE email problem`, async ({ page }) => {
		await page.goto(`${signIn}${search}`)
		// One message, its own: the generic cancellation (with its retry `error=1`) is not shown
		// beside it, because the callback appends its code to the retry path.
		await expect(page.getByRole("alert")).toHaveText(words)
	})
}

test("a deployment without a LINE channel shows LINE disabled with Coming soon", async ({
	page,
}) => {
	// The browser checks start the Worker with placeholder LINE secrets, so this stands in a
	// deployment that has none: production until the owner creates the channel (ADR 0007).
	await page.route("**/sign-in/", async (route) => {
		const response = await route.fetch()
		const body = (await response.text()).replace(
			'data-sign-in-line="on"',
			'data-sign-in-line="off"',
		)
		expect(body).toContain('data-sign-in-line="off"')
		await route.fulfill({ response, body })
	})
	await page.goto("/sign-in/")
	const buttons = page.locator(".button-stack button")
	await expect(buttons).toHaveText([
		"Continue with Google",
		"Continue with GitHub",
		"Sign in with a passkey",
		"Continue with LINE Coming soon",
	])
	await expect(buttons.first()).toHaveClass(/button-primary/)
	const line = page.getByRole("button", { name: "Continue with LINE Coming soon" })
	await expect(line).toBeDisabled()
	await expect(line.locator(".badge-soon")).toHaveText("Coming soon")
	// A disabled method has no action: the press leaves no sign-in request behind.
	let social = false
	page.on("request", (request) => {
		if (request.url().includes("/api/auth/sign-in/social")) social = true
	})
	const box = await line.boundingBox()
	if (box === null) throw new Error("the disabled LINE button has no box")
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
	await page.waitForTimeout(300)
	await expect(page).toHaveURL(/\/sign-in\/$/)
	expect(social).toBe(false)
})
