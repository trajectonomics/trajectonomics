import { describe, expect, it } from "bun:test"
import { buildAccountExport } from "./account-export"

const EXPORTED_AT = new Date("2026-12-03T10:00:00.000Z")

describe("buildAccountExport consent history", () => {
	it("writes the sentence the stored wording version stands for, in the language read", () => {
		const [consent] = buildAccountExport({
			exportedAt: EXPORTED_AT,
			account: {},
			signInMethods: [],
			passkeys: [],
			sessions: [],
			connectedApps: [],
			consentHistory: [
				{
					id: "consent-1",
					optedIn: true,
					wordingVersion: "2026-11-27",
					source: "account",
					language: "th",
					givenAt: "2026-12-01T09:00:00.000Z",
					withdrawnAt: null,
				},
			],
		}).consentHistory

		expect(consent?.optedIn).toBe(true)
		expect(consent?.language).toBe("th")
		expect(consent?.wording).toContain("เดือนละครั้ง")
		expect(consent?.givenAt).toBe("2026-12-01T09:00:00.000Z")
		expect(consent?.withdrawnAt).toBeNull()
	})

	it("orders connected apps and the consent history newest first", () => {
		const document = buildAccountExport({
			exportedAt: EXPORTED_AT,
			account: {},
			signInMethods: [],
			passkeys: [],
			sessions: [],
			connectedApps: [
				{ clientId: "older", approvedAt: new Date("2026-11-01T00:00:00.000Z") },
				{ clientId: "newer", approvedAt: new Date("2026-12-01T00:00:00.000Z") },
			],
			consentHistory: [
				{
					id: "older",
					optedIn: false,
					source: "account",
					language: "en",
					givenAt: "2026-11-01T00:00:00.000Z",
				},
				{
					id: "newer",
					optedIn: true,
					source: "account",
					language: "en",
					givenAt: "2026-12-01T00:00:00.000Z",
				},
			],
		})

		expect(document.connectedApps.map((app) => app.clientId)).toEqual(["newer", "older"])
		expect(document.consentHistory.map((consent) => consent.optedIn)).toEqual([true, false])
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

	it("leaves out a consent row whose opt-in or source cannot be read", () => {
		const document = buildAccountExport({
			exportedAt: EXPORTED_AT,
			account: {},
			signInMethods: [],
			passkeys: [],
			sessions: [],
			connectedApps: [],
			consentHistory: [{ id: "broken", optedIn: "yes", source: "account" }],
		})

		expect(document.consentHistory).toEqual([])
	})
})
