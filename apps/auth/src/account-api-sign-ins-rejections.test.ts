import { describe, expect, it } from "bun:test"
import { generateKeyPair, SignJWT } from "jose"
import { ACCOUNT_AUDIENCE, DATA_AUDIENCE } from "./core/resources"
import { accountToken, bearer, expectInvalidToken, mint, request } from "./oauth/account-api-auth"
import { insertUser, NOW } from "./oauth/account-api-fixtures"
import { TEST_BASE_URL, TEST_LEGACY_BASE_URL, testAuth } from "./oauth/test-auth"

describe("GET /account/sign-ins refusals", () => {
	it("answers invalid_request without a bearer token", async () => {
		const test = testAuth()

		const response = await test.auth.handler(request("/account/sign-ins"))

		expect(response.status).toBe(401)
		expect(response.headers.get("www-authenticate")).toBe("Bearer")
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(await response.json()).toEqual({ error: "invalid_request" })
	})

	it("answers invalid_request for a header that is not bearer", async () => {
		const test = testAuth()

		const response = await test.auth.handler(
			request("/account/sign-ins", { authorization: "Basic synthetic-credentials" }),
		)

		expect(response.status).toBe(401)
		expect(response.headers.get("www-authenticate")).toBe("Bearer")
		expect(await response.json()).toEqual({ error: "invalid_request" })
	})

	it("rejects a data-audience token", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { aud: DATA_AUDIENCE }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects an expired token", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { exp: Math.floor(NOW / 1_000) - 60 }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects a token signed by a foreign key with the platform's own kid", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		// Signing once provisions the platform's key row, whose `kid` the foreign token claims.
		await mint(test, accountToken("user-a"))
		const keyId = test.database.query('select "id" from "jwks" limit 1').get() as {
			id: string
		} | null
		expect(keyId).not.toBeNull()
		const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" })
		const foreign = await new SignJWT({ azp: "openjot" })
			.setProtectedHeader({ alg: "EdDSA", kid: keyId!.id })
			.setIssuer(TEST_BASE_URL)
			.setAudience(ACCOUNT_AUDIENCE)
			.setSubject("user-a")
			.setExpirationTime("15m")
			.sign(privateKey)

		const response = await test.auth.handler(request("/account/sign-ins", bearer(foreign)))

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects a token without azp", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		const { azp, ...withoutAzp } = accountToken("user-a")
		expect(azp).toBe("openjot")

		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, withoutAzp))),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects an azp whose client is not on the account audience", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { azp: "traj-data-web" }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects a token another issuer named, even signed by the platform's key", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { iss: "https://issuer.invalid" }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("still rejects an unknown issuer when a legacy issuer is listed", async () => {
		const test = testAuth({ AUTH_LEGACY_ISSUERS: TEST_LEGACY_BASE_URL })
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { iss: "https://issuer.invalid" }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("refuses the legacy issuer when AUTH_LEGACY_ISSUERS is empty", async () => {
		const test = testAuth({ AUTH_LEGACY_ISSUERS: "" })
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { iss: TEST_LEGACY_BASE_URL }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("refuses the legacy issuer when AUTH_LEGACY_ISSUERS is missing", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { iss: TEST_LEGACY_BASE_URL }))),
			),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})

	it("rejects a sender-constrained token, which a bare bearer cannot prove", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		const bound = accountToken("user-a", { cnf: { jkt: "synthetic-thumbprint" } })

		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, bound))),
		)

		expectInvalidToken(response)
		expect(await response.json()).toEqual({ error: "invalid_token" })
	})
})
