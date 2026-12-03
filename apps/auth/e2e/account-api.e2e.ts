/**
 * `GET /account/sign-ins` answers a bearer access token, so the unit checks prove its rules with
 * tokens they mint themselves. This drives the real flow instead: the `openjot` client signs two
 * phones in through the consent page, and the count is read with the tokens the provider issued,
 * rotated and revoked (ADR 0008 §1 and §2).
 */
import { expect, test } from "@playwright/test"
import { ACCOUNT_AUDIENCE } from "../src/core/resources"
import { BASE_URL } from "./base-url"
import { authorizeCode, CLIENT_ID, countSignIns, exchange, signIn, token } from "./openjot"
import { answerConsent, signUp } from "./people"

test("the account API counts phones from real OpenJot sign-ins", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)

	// Phone A signs in: the first authorize asks for consent, and the page's answer holds the code.
	const phoneA = signIn("phone-a")
	await page.goto(phoneA.path)
	await page.waitForURL(/\/consent\//)
	const consentAnswer = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === "/api/auth/oauth2/consent" &&
			response.request().method() === "POST",
	)
	await page.getByRole("button", { name: "Allow" }).click()
	const { url: callback } = (await (await consentAnswer).json()) as { url: string }
	const code = new URL(callback).searchParams.get("code")
	if (code === null || code === "") throw new Error(`no code in ${callback}`)
	const a = await exchange(page.request, code, phoneA.verifier)
	await countSignIns(page.request, a.access_token, 1)

	// Phone B signs in: consent exists, so the authorize request redirects straight to the app.
	const phoneB = signIn("phone-b")
	const b = await exchange(
		page.request,
		await authorizeCode(page.request, phoneB.path),
		phoneB.verifier,
	)
	await countSignIns(page.request, b.access_token, 2)
	// The count is the account's, not the calling phone's.
	await countSignIns(page.request, a.access_token, 2)

	// A rotation replaces the chain's head; it does not start a second chain.
	const rotated = await token(page.request, {
		grant_type: "refresh_token",
		refresh_token: a.refresh_token,
		client_id: CLIENT_ID,
		resource: ACCOUNT_AUDIENCE,
	})
	await countSignIns(page.request, rotated.access_token, 2)

	// Signing one phone out revokes its chain and leaves the other phone's.
	const revoked = await page.request.post(`${BASE_URL}/api/auth/oauth2/revoke`, {
		form: { token: rotated.refresh_token, token_type_hint: "refresh_token", client_id: CLIENT_ID },
		headers: { origin: BASE_URL },
	})
	expect(revoked.ok(), await revoked.text()).toBe(true)
	await countSignIns(page.request, b.access_token, 1)

	// An id token shares the access token's key and issuer but not its audience: refused.
	if (b.id_token === undefined) {
		test.info().annotations.push({ type: "skip", description: "no id_token in the answer" })
		return
	}
	const refused = await page.request.get(`${BASE_URL}/api/auth/account/sign-ins`, {
		headers: { authorization: `Bearer ${b.id_token}` },
	})
	expect(refused.status()).toBe(401)
	expect(refused.headers()["www-authenticate"]).toBe('Bearer error="invalid_token"')
	expect(refused.headers()["cache-control"]).toBe("no-store")
	expect(await refused.json()).toEqual({ error: "invalid_token" })
})
