import type { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { ACCOUNT_AUDIENCE } from "./core/resources"
import { request, sessionCookie } from "./oauth/account-api-auth"
import {
	DAY,
	insertConsent,
	insertRefreshToken,
	insertUser,
	NOW,
	RECENT_CONSENT,
} from "./oauth/account-api-fixtures"
import { testAuth } from "./oauth/test-auth"

function insertAccount(database: Database, userId: string, secret: string): void {
	const now = new Date(NOW).toISOString()
	database
		.query(
			'insert into "account" ("id","accountId","providerId","userId","accessToken","refreshToken","idToken","accessTokenExpiresAt","refreshTokenExpiresAt","scope","password","createdAt","updatedAt") values (?,?,?,?,?,?,?,?,?,?,?,?,?)',
		)
		.run(
			"account-1",
			"google-account-1",
			"google",
			userId,
			secret,
			`${secret}-refresh`,
			`${secret}-id`,
			null,
			null,
			"openid profile email",
			`${secret}-password`,
			now,
			now,
		)
}

function insertPasskey(database: Database, userId: string): void {
	database
		.query(
			'insert into "passkey" ("id","name","publicKey","userId","credentialID","counter","deviceType","backedUp","transports","createdAt","aaguid") values (?,?,?,?,?,?,?,?,?,?,?)',
		)
		.run(
			"passkey-1",
			"Phone",
			"synthetic-public-key",
			userId,
			"synthetic-credential-id",
			3,
			"multiDevice",
			1,
			JSON.stringify(["internal"]),
			new Date(NOW).toISOString(),
			null,
		)
}

function insertMarketingConsent(
	database: Database,
	row: { id: string; userId: string; givenAt: Date; language?: string },
): void {
	database
		.query(
			'insert into "marketingConsent" ("id","userId","optedIn","wordingVersion","source","language","givenAt","withdrawnAt") values (?,?,?,?,?,?,?,?)',
		)
		.run(
			row.id,
			row.userId,
			1,
			"2026-11-27",
			"account",
			row.language ?? "en",
			row.givenAt.toISOString(),
			null,
		)
}

describe("GET /account/export", () => {
	it("refuses a request without a session", async () => {
		const test = testAuth()

		const response = await test.auth.handler(request("/account/export"))

		expect(response.status).toBe(401)
	})

	it("downloads the account's own data and none of its secrets", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		insertUser(test.database, "user-b")
		insertAccount(test.database, "user-a", "secret-account-access-token")
		insertPasskey(test.database, "user-a")
		insertConsent(test.database, { id: "consent-a", userId: "user-a" })
		insertRefreshToken(test.database, {
			id: "a-1",
			userId: "user-a",
			authorizationCodeId: "chain-a",
		})
		insertRefreshToken(test.database, {
			id: "b-1",
			userId: "user-b",
			authorizationCodeId: "chain-b",
		})
		insertMarketingConsent(test.database, {
			id: "marketing-a",
			userId: "user-a",
			givenAt: new Date(NOW - DAY),
			language: "th",
		})
		insertMarketingConsent(test.database, {
			id: "marketing-b",
			userId: "user-b",
			givenAt: new Date(NOW - DAY),
		})
		const session = await sessionCookie(test, "user-a")

		const response = await test.auth.handler(request("/account/export", { cookie: session.cookie }))
		const body = await response.text()

		expect(response.status).toBe(200)
		expect(response.headers.get("content-type")).toBe("application/json")
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.get("content-disposition")).toMatch(
			/^attachment; filename="trajectonomics-account-\d{4}-\d{2}-\d{2}\.json"$/,
		)
		expect(body).not.toContain(session.token)
		expect(body).not.toContain("secret-account-access-token")
		expect(body).not.toContain("synthetic-credential-id")
		expect(body).not.toContain("synthetic-public-key")
		expect(body).not.toContain("user-b@example.test")

		const document = JSON.parse(body) as {
			format: string
			version: number
			account: { id: string; email: string }
			signInMethods: Array<{ providerId: string; accountId: string; createdAt: string }>
			passkeys: Array<{
				id: string
				name: string
				deviceType: string
				backedUp: boolean
				createdAt: string
			}>
			sessions: Array<{ createdAt: string }>
			connectedApps: Array<{
				clientId: string
				clientName: string
				approvedAt: string
				scopes: string[]
				resources: string[]
				liveSignIns: number
			}>
			consentHistory: Array<{ optedIn: boolean; wording: string; language: string }>
		}
		expect(document.format).toBe("trajectonomics-account-export")
		expect(document.version).toBe(1)
		expect(document.account).toMatchObject({ id: "user-a", email: "user-a@example.test" })
		expect(document.signInMethods).toEqual([
			{ providerId: "google", accountId: "google-account-1", createdAt: expect.any(String) },
		])
		expect(document.passkeys).toEqual([
			{
				id: "passkey-1",
				name: "Phone",
				deviceType: "multiDevice",
				backedUp: true,
				createdAt: expect.any(String),
			},
		])
		expect(document.sessions.length).toBe(1)
		expect(document.connectedApps).toEqual([
			{
				clientId: "openjot",
				clientName: "OpenJot",
				approvedAt: RECENT_CONSENT.toISOString(),
				scopes: ["openid", "profile", "offline_access"],
				resources: [ACCOUNT_AUDIENCE],
				liveSignIns: 1,
			},
		])
		expect(document.consentHistory).toHaveLength(1)
		expect(document.consentHistory[0]?.language).toBe("th")
		expect(document.consentHistory[0]?.wording).toContain("เดือนละครั้ง")
	})
})
