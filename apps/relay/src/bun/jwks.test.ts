import { afterEach, expect, test } from "bun:test"
import { generateKeyPair, SignJWT } from "jose"
import { createJwksSource } from "../web/jwks"
import { authenticate } from "./auth"
import { configFrom, type ServerConfig } from "./config"
import { startTestIssuer, type TestIssuer } from "./test-jwks"

const AUDIENCE = "https://sync.test"
const NOW = Math.floor(Date.now() / 1000) * 1000
const MINUTE = 60_000
const LONG = 30_000

let issuer: TestIssuer | undefined
afterEach(() => {
	issuer?.stop()
	issuer = undefined
})

async function startIssuer(): Promise<TestIssuer> {
	issuer = await startTestIssuer()
	return issuer
}

function platformConfig(url: string): ServerConfig {
	const result = configFrom({ RELAY_AUTH: "platform", RELAY_ISSUER: url, RELAY_AUDIENCE: AUDIENCE })
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}

const requestWith = (token: string): Request =>
	new Request("http://relay.test/v1/me", { headers: { authorization: `Bearer ${token}` } })

test(
	"five concurrent valid tokens at a cold start share one JWKS fetch, and all are admitted",
	async () => {
		const keys = await startIssuer()
		const config = platformConfig(keys.issuer)
		const jwks = createJwksSource((url, init) => fetch(url, init))
		const tokens = await Promise.all(
			Array.from({ length: 5 }, () => keys.sign("acc-ana", { nowMs: NOW })),
		)
		const results = await Promise.all(
			tokens.map((token) => authenticate(requestWith(token), config, jwks, NOW)),
		)
		expect(results.every((result) => result.ok)).toBe(true)
		expect(keys.fetches()).toBe(1)
	},
	LONG,
)

test(
	"five concurrent tokens with a new kid after rotation share one refetch, and all are admitted",
	async () => {
		const keys = await startIssuer()
		const config = platformConfig(keys.issuer)
		const jwks = createJwksSource((url, init) => fetch(url, init))
		await authenticate(requestWith(await keys.sign("acc-ana", { nowMs: NOW })), config, jwks, NOW)
		expect(keys.fetches()).toBe(1)
		await keys.rotate()
		const later = NOW + 2 * MINUTE
		const tokens = await Promise.all(
			Array.from({ length: 5 }, () => keys.sign("acc-ana", { nowMs: later })),
		)
		const results = await Promise.all(
			tokens.map((token) => authenticate(requestWith(token), config, jwks, later)),
		)
		expect(results.every((result) => result.ok)).toBe(true)
		expect(keys.fetches()).toBe(2)
	},
	LONG,
)

test(
	"fifty tokens with random kids at a cold start cause one JWKS fetch, and all are refused",
	async () => {
		const keys = await startIssuer()
		const config = platformConfig(keys.issuer)
		const jwks = createJwksSource((url, init) => fetch(url, init))
		const tokens = await Promise.all(
			Array.from({ length: 50 }, (_, index) =>
				keys.sign("acc-ana", { nowMs: NOW, kid: `random-${index}` }),
			),
		)
		const results = await Promise.all(
			tokens.map((token) => authenticate(requestWith(token), config, jwks, NOW)),
		)
		expect(results.every((result) => !result.ok && result.status === 401)).toBe(true)
		expect(keys.fetches()).toBe(1)
	},
	LONG,
)

test(
	"an HS256 token and an RS256 token are refused with 401: only EdDSA is accepted",
	async () => {
		const keys = await startIssuer()
		const config = platformConfig(keys.issuer)
		const jwks = createJwksSource((url, init) => fetch(url, init))
		const seconds = Math.floor(NOW / 1000)
		const claims = (alg: string) =>
			new SignJWT({})
				.setProtectedHeader({ alg, kid: "test-0" })
				.setSubject("acc-ana")
				.setIssuer(keys.issuer)
				.setAudience(AUDIENCE)
				.setIssuedAt(seconds)
				.setExpirationTime(seconds + 600)
		const hmac = await claims("HS256").sign(new TextEncoder().encode("h".repeat(32)))
		const rsa = await generateKeyPair("RS256")
		const rs = await claims("RS256").sign(rsa.privateKey)
		expect(await authenticate(requestWith(hmac), config, jwks, NOW)).toEqual({
			ok: false,
			status: 401,
		})
		expect(await authenticate(requestWith(rs), config, jwks, NOW)).toEqual({
			ok: false,
			status: 401,
		})
	},
	LONG,
)
