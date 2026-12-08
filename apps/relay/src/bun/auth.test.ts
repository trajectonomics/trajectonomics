import { afterEach, describe, expect, test } from "bun:test"
import {
	createJwksSource,
	defaultJwksSource,
	JWKS_MAX_STALE_MS,
	type JwksSource,
} from "../web/jwks"
import { authenticate } from "./auth"
import { configFrom } from "./config"
import { startTestIssuer, type TestIssuer } from "./test-jwks"

const TOKEN = "k".repeat(40)
const NOW = Math.floor(Date.now() / 1000) * 1000
const MINUTE = 60_000
const HOUR = 3_600_000
const AUDIENCE = "https://sync.test"

const requestWith = (token?: string): Request =>
	new Request("http://relay.test/v1/me", {
		headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
	})

function configOf(env: Record<string, string>) {
	const result = configFrom(env)
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

const noneMode = (token?: string) => configOf({ RELAY_TOKEN: token ?? "", RELAY_ACCOUNT: "ana" })

let issuer: TestIssuer | undefined
afterEach(() => {
	issuer?.stop()
	issuer = undefined
})

describe("none mode", () => {
	test("the right bearer token is admitted as the configured account", async () => {
		const config = noneMode(TOKEN)
		expect(await authenticate(requestWith(TOKEN), config, defaultJwksSource, NOW)).toEqual({
			ok: true,
			accountId: "ana",
		})
	})

	test("a wrong or missing token is refused with 401", async () => {
		const config = noneMode(TOKEN)
		const wrong = await authenticate(requestWith("x".repeat(40)), config, defaultJwksSource, NOW)
		const none = await authenticate(requestWith(), config, defaultJwksSource, NOW)
		expect(wrong).toEqual({ ok: false, status: 401 })
		expect(none).toEqual({ ok: false, status: 401 })
	})

	test("with no token configured, the loopback relay admits any request as the account", async () => {
		const config = configOf({})
		expect(await authenticate(requestWith(), config, defaultJwksSource, NOW)).toEqual({
			ok: true,
			accountId: "local",
		})
	})
})

describe("platform mode", () => {
	test("a valid token admits its subject, and a wrong audience, issuer or expiry is refused", async () => {
		issuer = await startTestIssuer()
		const config = configOf({
			RELAY_AUTH: "platform",
			RELAY_ISSUER: issuer.issuer,
			RELAY_AUDIENCE: AUDIENCE,
		})
		const jwks = createJwksSource((url, init) => fetch(url, init))
		const valid = await issuer.sign("acc-ana", { nowMs: NOW })
		const audience = await issuer.sign("acc-ana", { nowMs: NOW, audience: "https://other.test" })
		const iss = await issuer.sign("acc-ana", { nowMs: NOW, issuer: "https://elsewhere.test" })
		const expired = await issuer.sign("acc-ana", { nowMs: NOW - 2 * HOUR })
		expect(await authenticate(requestWith(valid), config, jwks, NOW)).toEqual({
			ok: true,
			accountId: "acc-ana",
		})
		expect(await authenticate(requestWith(audience), config, jwks, NOW)).toEqual({
			ok: false,
			status: 401,
		})
		expect(await authenticate(requestWith(iss), config, jwks, NOW)).toEqual({
			ok: false,
			status: 401,
		})
		expect(await authenticate(requestWith(expired), config, jwks, NOW)).toEqual({
			ok: false,
			status: 401,
		})
	})

	test("a token with an unknown kid refetches the JWKS once, and only once per call", async () => {
		issuer = await startTestIssuer()
		const config = configOf({
			RELAY_AUTH: "platform",
			RELAY_ISSUER: issuer.issuer,
			RELAY_AUDIENCE: AUDIENCE,
		})
		const jwks = createJwksSource((url, init) => fetch(url, init))
		const old = await issuer.sign("acc-ana", { nowMs: NOW })
		await authenticate(requestWith(old), config, jwks, NOW)
		expect(issuer.fetches()).toBe(1)
		await issuer.rotate()
		const rotated = await issuer.sign("acc-ana", { nowMs: NOW + 2 * MINUTE })
		expect(await authenticate(requestWith(rotated), config, jwks, NOW + 2 * MINUTE)).toEqual({
			ok: true,
			accountId: "acc-ana",
		})
		expect(issuer.fetches()).toBe(2)
		const unknown = await issuer.sign("acc-ana", { nowMs: NOW + 4 * MINUTE, kid: "never-served" })
		expect(await authenticate(requestWith(unknown), config, jwks, NOW + 4 * MINUTE)).toEqual({
			ok: false,
			status: 401,
		})
		expect(issuer.fetches()).toBe(3)
	})

	test("with the issuer down, a fresh cache still admits, a stale one within a day does, and none answers 503", async () => {
		issuer = await startTestIssuer()
		const config = configOf({
			RELAY_AUTH: "platform",
			RELAY_ISSUER: issuer.issuer,
			RELAY_AUDIENCE: AUDIENCE,
		})
		const jwks = createJwksSource((url, init) => fetch(url, init))
		await authenticate(requestWith(await issuer.sign("acc-ana", { nowMs: NOW })), config, jwks, NOW)
		issuer.stop()
		const fresh = await issuer.sign("acc-ana", { nowMs: NOW + 30 * MINUTE })
		expect(await authenticate(requestWith(fresh), config, jwks, NOW + 30 * MINUTE)).toMatchObject({
			ok: true,
		})
		const stale = await issuer.sign("acc-ana", { nowMs: NOW + 2 * HOUR })
		expect(await authenticate(requestWith(stale), config, jwks, NOW + 2 * HOUR)).toMatchObject({
			ok: true,
		})
		const cold = createJwksSource((url, init) => fetch(url, init))
		expect(await authenticate(requestWith(fresh), config, cold, NOW + 30 * MINUTE)).toEqual({
			ok: false,
			status: 503,
		})
		const withdrawn = await issuer.sign("acc-ana", { nowMs: NOW + JWKS_MAX_STALE_MS + HOUR })
		const past = await authenticate(
			requestWith(withdrawn),
			config,
			jwks,
			NOW + JWKS_MAX_STALE_MS + HOUR,
		)
		expect(past).toEqual({ ok: false, status: 503 })
	})

	test("a missing bearer is refused with 401 before the issuer is asked", async () => {
		const config = configOf({ RELAY_AUTH: "platform", RELAY_ISSUER: "http://127.0.0.1:9" })
		let asked = false
		const jwks: JwksSource = {
			get: async () => {
				asked = true
				throw new Error("not reached")
			},
		}
		expect(await authenticate(requestWith(), config, jwks, NOW)).toEqual({ ok: false, status: 401 })
		expect(asked).toBe(false)
	})
})
