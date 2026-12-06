import { describe, expect, it } from "bun:test"
import { type LegacyHostRule, legacyHostRedirect } from "./host"

const LEGACY_HOST = "auth.trajectonomics.com"
const CANONICAL_ORIGIN = "https://platform.trajectonomics.com"

const RULE: LegacyHostRule = {
	legacyHosts: [LEGACY_HOST],
	canonicalOrigin: CANONICAL_ORIGIN,
}

/** A URL on the legacy host, as the Worker receives it. */
function legacy(path: string, host = LEGACY_HOST): URL {
	return new URL(`https://${host}${path}`)
}

describe("a host that is not legacy", () => {
	it("serves normally on the canonical host", () => {
		expect(legacyHostRedirect(new URL(`${CANONICAL_ORIGIN}/sign-in/`), "GET", RULE)).toBeNull()
	})

	it("serves normally on any other host, including a lookalike", () => {
		for (const url of [
			legacy("/sign-in/", "www.trajectonomics.com"),
			legacy("/sign-in/", "localhost:8787"),
			legacy("/sign-in/", `${LEGACY_HOST}.evil.test`),
		]) {
			expect(legacyHostRedirect(url, "GET", RULE)).toBeNull()
		}
	})

	it("never matches a loopback development origin", () => {
		const local: LegacyHostRule = {
			legacyHosts: [LEGACY_HOST],
			canonicalOrigin: "http://localhost:8787",
		}
		expect(legacyHostRedirect(new URL("http://localhost:8787/sign-in/"), "GET", local)).toBeNull()
	})
})

describe("an endpoint path on the legacy host", () => {
	it("serves the API as it is, for every method", () => {
		expect(legacyHostRedirect(legacy("/api/"), "POST", RULE)).toBeNull()
		expect(legacyHostRedirect(legacy("/api/auth/oauth2/token"), "POST", RULE)).toBeNull()
		expect(legacyHostRedirect(legacy("/api/auth/ok"), "GET", RULE)).toBeNull()
	})

	it("serves the key alias and the discovery documents as they are", () => {
		expect(legacyHostRedirect(legacy("/jwks"), "GET", RULE)).toBeNull()
		expect(legacyHostRedirect(legacy("/jwks"), "POST", RULE)).toBeNull()
		expect(legacyHostRedirect(legacy("/.well-known/openid-configuration"), "GET", RULE)).toBeNull()
		expect(
			legacyHostRedirect(legacy("/.well-known/oauth-authorization-server/api/auth"), "GET", RULE),
		).toBeNull()
	})

	it("redirects a path that only looks like an endpoint", () => {
		expect(legacyHostRedirect(legacy("/apix"), "GET", RULE)).not.toBeNull()
		expect(legacyHostRedirect(legacy("/jwks/"), "GET", RULE)).not.toBeNull()
	})
})

describe("a person-facing path on the legacy host", () => {
	it("moves a GET to the canonical origin", () => {
		expect(legacyHostRedirect(legacy("/"), "GET", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/`,
			status: 301,
		})
		expect(legacyHostRedirect(legacy("/th/sign-in/"), "GET", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/th/sign-in/`,
			status: 301,
		})
		expect(legacyHostRedirect(legacy("/account/"), "HEAD", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/account/`,
			status: 301,
		})
	})

	it("keeps a signed query byte for byte", () => {
		const search = "?client_id=traj-data-collector&sig=abc%2Bdef%3D&state=x%26y"
		expect(legacyHostRedirect(legacy(`/sign-in/${search}`), "GET", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/sign-in/${search}`,
			status: 301,
		})
	})

	it("keeps a device user_code", () => {
		expect(legacyHostRedirect(legacy("/device/?user_code=ABCD-EFGH"), "GET", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/device/?user_code=ABCD-EFGH`,
			status: 301,
		})
	})

	it("answers 308 for every other method, so it repeats the same method and body", () => {
		expect(legacyHostRedirect(legacy("/device/approve"), "POST", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/device/approve`,
			status: 308,
		})
		expect(legacyHostRedirect(legacy("/consent/"), "PUT", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/consent/`,
			status: 308,
		})
	})

	it("ignores the host's case and port", () => {
		const rule: LegacyHostRule = {
			legacyHosts: ["AUTH.Trajectonomics.COM:443"],
			canonicalOrigin: `${CANONICAL_ORIGIN}/`,
		}
		expect(legacyHostRedirect(legacy("/sign-in/", `${LEGACY_HOST}:443`), "GET", rule)).toEqual({
			location: `${CANONICAL_ORIGIN}/sign-in/`,
			status: 301,
		})
	})

	it("treats a fully qualified host with a trailing dot as the legacy host", () => {
		expect(legacyHostRedirect(legacy("/sign-in/", `${LEGACY_HOST}.`), "GET", RULE)).toEqual({
			location: `${CANONICAL_ORIGIN}/sign-in/`,
			status: 301,
		})
	})
})
