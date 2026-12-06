import { describe, expect, it } from "bun:test"
import { REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS } from "./core/resources"
import { accountToken, bearer, mint, request } from "./oauth/account-api-auth"
import {
	DAY,
	insertConsent,
	insertRefreshToken,
	insertUser,
	NOW,
} from "./oauth/account-api-fixtures"
import { TEST_LEGACY_BASE_URL, testAuth } from "./oauth/test-auth"

describe("GET /account/sign-ins", () => {
	it("counts the token holder's live chains for the token's client only", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		insertUser(test.database, "user-b")
		insertConsent(test.database, { id: "consent-a", userId: "user-a" })
		// Chain A: three rotated rows sharing one authorization code. Only the last is a live head.
		insertRefreshToken(test.database, {
			id: "a-1",
			userId: "user-a",
			authorizationCodeId: "chain-a",
			revoked: new Date(NOW - 2 * DAY),
		})
		insertRefreshToken(test.database, {
			id: "a-2",
			userId: "user-a",
			authorizationCodeId: "chain-a",
			revoked: new Date(NOW - DAY),
		})
		insertRefreshToken(test.database, {
			id: "a-3",
			userId: "user-a",
			authorizationCodeId: "chain-a",
		})
		insertRefreshToken(test.database, {
			id: "a-4",
			userId: "user-a",
			authorizationCodeId: "chain-b",
		})
		// A chain that signed out, and a head that outlived its refresh token.
		insertRefreshToken(test.database, {
			id: "a-revoked",
			userId: "user-a",
			authorizationCodeId: "chain-c",
			revoked: new Date(NOW - DAY),
		})
		insertRefreshToken(test.database, {
			id: "a-expired",
			userId: "user-a",
			authorizationCodeId: "chain-d",
			expiresAt: new Date(NOW - DAY),
		})
		// Another user's chain, and another client's chain, are not this token's count.
		insertRefreshToken(test.database, {
			id: "b-1",
			userId: "user-b",
			authorizationCodeId: "chain-e",
		})
		insertRefreshToken(test.database, {
			id: "a-data",
			userId: "user-a",
			clientId: "traj-data-collector",
			authorizationCodeId: "chain-f",
		})

		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, accountToken("user-a")))),
		)

		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(await response.json()).toEqual({ clientId: "openjot", liveSignIns: 2 })
	})

	it("answers zero once the consent is outside the grant lifetime", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		insertConsent(test.database, {
			id: "consent-a",
			userId: "user-a",
			createdAt: new Date(NOW - REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS * 1_000 - DAY),
		})
		insertRefreshToken(test.database, {
			id: "a-1",
			userId: "user-a",
			authorizationCodeId: "chain-a",
		})

		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, accountToken("user-a")))),
		)

		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ clientId: "openjot", liveSignIns: 0 })
	})

	it("answers zero when the person never approved the client", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		insertRefreshToken(test.database, {
			id: "a-1",
			userId: "user-a",
			authorizationCodeId: "chain-a",
		})

		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, accountToken("user-a")))),
		)

		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ clientId: "openjot", liveSignIns: 0 })
	})

	it("counts every head when the live rows run past a hundred", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		insertConsent(test.database, { id: "consent-a", userId: "user-a" })
		for (let index = 0; index < 105; index += 1) {
			insertRefreshToken(test.database, {
				id: `a-${String(index).padStart(3, "0")}`,
				userId: "user-a",
				authorizationCodeId: `chain-${index}`,
			})
		}
		const response = await test.auth.handler(
			request("/account/sign-ins", bearer(await mint(test, accountToken("user-a")))),
		)

		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ clientId: "openjot", liveSignIns: 105 })
	})

	it("accepts a token the legacy host issued while AUTH_LEGACY_ISSUERS lists it", async () => {
		const test = testAuth({ AUTH_LEGACY_ISSUERS: TEST_LEGACY_BASE_URL })
		insertUser(test.database, "user-a")
		insertConsent(test.database, { id: "consent-a", userId: "user-a" })
		insertRefreshToken(test.database, {
			id: "a-1",
			userId: "user-a",
			authorizationCodeId: "chain-a",
		})

		const response = await test.auth.handler(
			request(
				"/account/sign-ins",
				bearer(await mint(test, accountToken("user-a", { iss: TEST_LEGACY_BASE_URL }))),
			),
		)

		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(await response.json()).toEqual({ clientId: "openjot", liveSignIns: 1 })
	})
})
