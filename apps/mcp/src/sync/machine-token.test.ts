import { describe, expect, test } from "bun:test"
import { ed25519PublicKey, fromBase64url, type Random, verify } from "@trajectonomics/sync-core"
import { MCP_SCOPE, machineTokenSource } from "./machine-token"

const SEED = new Uint8Array(32).fill(7)
const ENDPOINT = "https://platform.trajectonomics.com/api/auth/oauth2/token"

function rig(nowMs = 1_700_000_000_000, kid = "mcp-reader-test-1") {
	const calls: { url: string; init: RequestInit }[] = []
	let clock = nowMs
	const random: Random = (length) => new Uint8Array(length).fill(9)
	const fetchFn = (async (url: string | URL | Request, init: RequestInit = {}) => {
		calls.push({ url: String(url), init })
		return new Response(JSON.stringify({ access_token: `tok-${calls.length}`, expires_in: 900 }), {
			headers: { "content-type": "application/json" },
		})
	}) as typeof fetch
	const source = machineTokenSource({
		tokenEndpoint: ENDPOINT,
		clientId: "traj-mcp",
		kid,
		seed: SEED,
		resource: "https://sync.trajectonomics.com",
		fetchFn,
		now: () => clock,
		random,
	})
	return { calls, source, setNow: (ms: number) => (clock = ms) }
}

function assertionOf(call: { url: string; init: RequestInit }): {
	form: URLSearchParams
	header: Record<string, unknown>
} {
	const form = new URLSearchParams(String(call.init.body))
	return { form, header: JSON.parse(decodePart(form.get("client_assertion")?.split(".")[0] ?? "")) }
}

function decodePart(part: string): string {
	return new TextDecoder().decode(fromBase64url(part) ?? new Uint8Array())
}

describe("machineTokenSource", () => {
	test("mints with a signed assertion naming this client, the endpoint, the relay and the one scope", async () => {
		const { calls, source } = rig(1_700_000_000_000, "mcp-reader-1")
		expect(await source()).toBe("tok-1")
		expect(calls).toHaveLength(1)
		expect(calls[0]?.url).toBe(ENDPOINT)

		const { form, header } = assertionOf(calls[0] as (typeof calls)[number])
		expect(header).toMatchObject({ alg: "EdDSA", typ: "JWT", kid: "mcp-reader-1" })
		expect(form.get("grant_type")).toBe("client_credentials")
		expect(form.get("client_id")).toBe("traj-mcp")
		expect(form.get("client_assertion_type")).toBe(
			"urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
		)
		expect(form.get("resource")).toBe("https://sync.trajectonomics.com")
		expect(form.get("scope")).toBe(MCP_SCOPE)

		const [head, claimsPart, signaturePart] = String(form.get("client_assertion")).split(".")
		const claims = JSON.parse(decodePart(claimsPart ?? "")) as Record<string, unknown>
		expect(claims).toMatchObject({ iss: "traj-mcp", sub: "traj-mcp", aud: ENDPOINT })
		expect((claims["exp"] as number) - (claims["iat"] as number)).toBe(60)
		expect(typeof claims["jti"]).toBe("string")
		expect(
			verify({
				publicKey: ed25519PublicKey(SEED),
				message: new TextEncoder().encode(`${head}.${claimsPart}`),
				signature: fromBase64url(signaturePart ?? "") ?? new Uint8Array(),
			}),
		).toBe(true)
	})

	test("reuses the token until a minute before expiry, then mints again", async () => {
		const t0 = 1_700_000_000_000
		const { calls, source, setNow } = rig(t0)
		expect(await source()).toBe("tok-1")
		setNow(t0 + 800_000)
		expect(await source()).toBe("tok-1")
		expect(calls).toHaveLength(1)
		setNow(t0 + 850_000)
		expect(await source()).toBe("tok-2")
		expect(calls).toHaveLength(2)
	})

	test("an endpoint failure names the status and mints nothing", async () => {
		const source = machineTokenSource({
			tokenEndpoint: ENDPOINT,
			clientId: "traj-mcp",
			kid: "mcp-reader-test-failure",
			seed: SEED,
			resource: "https://sync.trajectonomics.com",
			fetchFn: (async () => new Response("no", { status: 401 })) as unknown as typeof fetch,
			now: () => 0,
			random: (length) => new Uint8Array(length),
		})
		await expect(source()).rejects.toThrow("token endpoint answered 401")
	})
})
