import { describe, expect, it } from "bun:test"
import { buildAccountExport } from "./account-export"
import { ACCOUNT_AUDIENCE } from "./resources"

const EXPORTED_AT = new Date("2026-12-03T10:00:00.000Z")

describe("buildAccountExport", () => {
	it("writes the ADR 0008 §4 document in the listed key order", () => {
		const document = buildAccountExport({
			exportedAt: EXPORTED_AT,
			account: {
				id: "user-1",
				name: "Test Person",
				email: "person@example.test",
				emailVerified: true,
				image: null,
				createdAt: new Date("2026-11-01T09:00:00.000Z"),
				updatedAt: new Date("2026-12-02T09:00:00.000Z"),
			},
			signInMethods: [
				{
					providerId: "google",
					accountId: "google-account-1",
					createdAt: new Date("2026-11-01T09:00:00.000Z"),
				},
			],
			passkeys: [
				{
					id: "passkey-1",
					name: "Phone",
					deviceType: "multiDevice",
					backedUp: true,
					createdAt: new Date("2026-11-02T09:00:00.000Z"),
				},
			],
			sessions: [
				{
					createdAt: new Date("2026-11-03T09:00:00.000Z"),
					updatedAt: new Date("2026-11-04T09:00:00.000Z"),
					expiresAt: new Date("2026-11-10T09:00:00.000Z"),
					ipAddress: "203.0.113.7",
					userAgent: "synthetic-agent",
				},
			],
			connectedApps: [
				{
					clientId: "openjot",
					clientName: "OpenJot",
					approvedAt: new Date("2026-11-05T09:00:00.000Z"),
					// A raw D1 row holds the list as JSON text; the builder must read both shapes.
					scopes: '["openid","profile"]',
					resources: [ACCOUNT_AUDIENCE],
					liveSignIns: 2,
				},
			],
			consentHistory: [
				{
					id: "consent-1",
					userId: "user-1",
					optedIn: true,
					wordingVersion: "2026-11-27",
					source: "account",
					language: "th",
					givenAt: new Date("2026-12-01T09:00:00.000Z"),
					withdrawnAt: null,
				},
			],
		})

		expect(Object.keys(document)).toEqual([
			"format",
			"version",
			"exportedAt",
			"account",
			"signInMethods",
			"passkeys",
			"sessions",
			"connectedApps",
			"consentHistory",
			"elsewhere",
		])
		expect(document.format).toBe("trajectonomics-account-export")
		expect(document.version).toBe(1)
		expect(document.exportedAt).toBe("2026-12-03T10:00:00.000Z")
		expect(document.account).toEqual({
			id: "user-1",
			name: "Test Person",
			email: "person@example.test",
			emailVerified: true,
			image: null,
			createdAt: "2026-11-01T09:00:00.000Z",
			updatedAt: "2026-12-02T09:00:00.000Z",
		})
		expect(document.signInMethods).toEqual([
			{
				providerId: "google",
				accountId: "google-account-1",
				createdAt: "2026-11-01T09:00:00.000Z",
			},
		])
		expect(document.passkeys).toEqual([
			{
				id: "passkey-1",
				name: "Phone",
				deviceType: "multiDevice",
				backedUp: true,
				createdAt: "2026-11-02T09:00:00.000Z",
			},
		])
		expect(document.sessions).toEqual([
			{
				createdAt: "2026-11-03T09:00:00.000Z",
				updatedAt: "2026-11-04T09:00:00.000Z",
				expiresAt: "2026-11-10T09:00:00.000Z",
				ipAddress: "203.0.113.7",
				userAgent: "synthetic-agent",
			},
		])
		expect(document.connectedApps).toEqual([
			{
				clientId: "openjot",
				clientName: "OpenJot",
				approvedAt: "2026-11-05T09:00:00.000Z",
				scopes: ["openid", "profile"],
				resources: [ACCOUNT_AUDIENCE],
				liveSignIns: 2,
			},
		])
		expect(document.elsewhere).toEqual({
			aiUsageContributions: "https://trajectonomics.com/data/me",
		})
	})

	it("leaves a value it cannot read as null rather than borrowing one", () => {
		const document = buildAccountExport({
			exportedAt: EXPORTED_AT,
			account: { id: 42, name: "Test Person", emailVerified: 1 },
			signInMethods: [],
			passkeys: [{ id: "passkey-1", backedUp: 0, createdAt: "not-a-date" }],
			sessions: [],
			connectedApps: [],
			consentHistory: [],
		})

		expect(document.account).toEqual({
			id: null,
			name: "Test Person",
			email: null,
			emailVerified: true,
			image: null,
			createdAt: null,
			updatedAt: null,
		})
		expect(document.passkeys[0]).toEqual({
			id: "passkey-1",
			name: null,
			deviceType: null,
			backedUp: false,
			createdAt: null,
		})
	})
})
