import { describe, expect, it } from "bun:test"
import { buildAccountExport } from "./account-export"
import type { StoredConsent } from "./marketing-consent-rules"
import { ACCOUNT_AUDIENCE } from "./resources"

const EXPORTED_AT = new Date("2026-12-03T10:00:00.000Z")

/** A document built from rows that carry a secret in every column the document must not copy. */
function leakingDocument() {
	// Typed as loose records on purpose: a real adapter row also carries every other column.
	const account: Record<string, unknown> = {
		id: "user-1",
		name: "Test Person",
		email: "person@example.test",
		emailVerified: true,
		image: null,
		createdAt: new Date("2026-11-01T09:00:00.000Z"),
		updatedAt: new Date("2026-12-02T09:00:00.000Z"),
		accessToken: "secret-account-access-token",
		refreshToken: "secret-account-refresh-token",
		idToken: "secret-account-id-token",
		password: "secret-account-password-hash",
		unknownColumn: "secret-account-unknown",
	}
	const signInMethod: Record<string, unknown> = {
		providerId: "google",
		accountId: "google-account-1",
		createdAt: new Date("2026-11-01T09:00:00.000Z"),
		accessToken: "secret-sign-in-access-token",
		refreshToken: "secret-sign-in-refresh-token",
		password: "secret-sign-in-password",
	}
	const passkey: Record<string, unknown> = {
		id: "passkey-1",
		name: "Phone",
		deviceType: "multiDevice",
		backedUp: true,
		createdAt: new Date("2026-11-02T09:00:00.000Z"),
		publicKey: "secret-passkey-public-key",
		credentialID: "secret-passkey-credential-id",
		counter: 7,
		transports: "secret-passkey-transports",
	}
	const session: Record<string, unknown> = {
		createdAt: new Date("2026-11-03T09:00:00.000Z"),
		updatedAt: new Date("2026-11-04T09:00:00.000Z"),
		expiresAt: new Date("2026-11-10T09:00:00.000Z"),
		ipAddress: "203.0.113.7",
		userAgent: "synthetic-agent",
		token: "secret-session-token",
	}
	const connectedApp: Record<string, unknown> = {
		clientId: "openjot",
		clientName: "OpenJot",
		approvedAt: new Date("2026-11-05T09:00:00.000Z"),
		scopes: '["openid","profile"]',
		resources: [ACCOUNT_AUDIENCE],
		liveSignIns: 2,
		token: "secret-consent-token",
	}
	const consent: StoredConsent & Record<string, unknown> = {
		id: "consent-1",
		userId: "user-1",
		optedIn: true,
		wordingVersion: "2026-11-27",
		source: "account",
		language: "th",
		givenAt: new Date("2026-12-01T09:00:00.000Z"),
		withdrawnAt: null,
		token: "secret-marketing-token",
		unknownColumn: "secret-marketing-unknown",
	}

	return buildAccountExport({
		exportedAt: EXPORTED_AT,
		account,
		signInMethods: [signInMethod],
		passkeys: [passkey],
		sessions: [session],
		connectedApps: [connectedApp],
		consentHistory: [consent],
	})
}

describe("buildAccountExport allowlist", () => {
	it("never copies a token, a credential or an unknown column", () => {
		const json = JSON.stringify(leakingDocument())

		for (const key of [
			"token",
			"accessToken",
			"refreshToken",
			"idToken",
			"password",
			"publicKey",
			"credentialID",
			"counter",
			"transports",
			"unknownColumn",
		]) {
			expect(json).not.toContain(`"${key}"`)
		}
		for (const value of [
			"secret-account-access-token",
			"secret-account-refresh-token",
			"secret-account-id-token",
			"secret-account-password-hash",
			"secret-account-unknown",
			"secret-sign-in-access-token",
			"secret-sign-in-refresh-token",
			"secret-sign-in-password",
			"secret-passkey-public-key",
			"secret-passkey-credential-id",
			"secret-passkey-transports",
			"secret-session-token",
			"secret-consent-token",
			"secret-marketing-token",
			"secret-marketing-unknown",
		]) {
			expect(json).not.toContain(value)
		}
	})
})
