import { describe, expect, it } from "bun:test"
import { liveSignIns, type RefreshTokenRow } from "./live-sign-ins"

const NOW = new Date("2026-12-03T10:00:00.000Z")
const APPROVED = new Date("2026-11-01T00:00:00.000Z")
const LIFETIME_SECONDS = 7_776_000
const LATER = new Date("2026-12-20T00:00:00.000Z")

function head(overrides: Partial<RefreshTokenRow> = {}): RefreshTokenRow {
	return {
		id: "head-1",
		authorizationCodeId: "code-1",
		expiresAt: LATER,
		revoked: null,
		...overrides,
	}
}

function count(heads: readonly RefreshTokenRow[], approvedAt: Date | null = APPROVED): number {
	return liveSignIns({ heads, approvedAt, now: NOW, lifetimeSeconds: LIFETIME_SECONDS })
}

describe("liveSignIns", () => {
	it("counts the rotated rows of one chain once", () => {
		expect(
			count([
				head({ id: "row-1", authorizationCodeId: "chain-a" }),
				head({ id: "row-2", authorizationCodeId: "chain-a" }),
				head({ id: "row-3", authorizationCodeId: "chain-b" }),
			]),
		).toBe(2)
	})

	it("does not count a revoked head", () => {
		expect(
			count([
				head({ id: "live", authorizationCodeId: "chain-a" }),
				head({ id: "revoked", authorizationCodeId: "chain-b", revoked: new Date() }),
			]),
		).toBe(1)
	})

	it("does not count an expired head", () => {
		expect(
			count([
				head({ id: "live", authorizationCodeId: "chain-a" }),
				head({
					id: "expired",
					authorizationCodeId: "chain-b",
					expiresAt: "2026-12-03T09:59:59.000Z",
				}),
			]),
		).toBe(1)
		// The boundary is strict: a head that expires exactly now is no longer live.
		expect(count([head({ expiresAt: NOW })])).toBe(0)
	})

	it("treats each row without an authorization code as its own chain", () => {
		expect(
			count([
				head({ id: "row-a", authorizationCodeId: null }),
				head({ id: "row-b", authorizationCodeId: null }),
				{ id: "row-c", expiresAt: LATER, revoked: null },
				head({ id: "row-d", authorizationCodeId: "" }),
			]),
		).toBe(4)
	})

	it("reads an epoch millisecond expiry as well as a date or ISO text", () => {
		expect(count([head({ expiresAt: LATER.getTime() })])).toBe(1)
		expect(count([head({ expiresAt: LATER })])).toBe(1)
		expect(count([head({ expiresAt: LATER.toISOString() })])).toBe(1)
	})

	it("does not count a head whose expiry cannot be read", () => {
		expect(count([head({ expiresAt: "not-a-date" })])).toBe(0)
		expect(count([{ id: "row-e", authorizationCodeId: "code-e", revoked: null }])).toBe(0)
	})

	it("answers zero once the consent is outside the grant lifetime", () => {
		const expired = new Date(APPROVED.getTime() - LIFETIME_SECONDS * 1_000)
		expect(count([head()], expired)).toBe(0)
	})

	it("answers zero when the consent is missing", () => {
		expect(count([head()], null)).toBe(0)
	})

	it("answers zero with no live head at all", () => {
		expect(count([])).toBe(0)
	})
})
