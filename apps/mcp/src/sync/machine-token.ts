import { type Random, sign, toBase64url, toHex } from "@trajectonomics/sync-core"

/** The one scope the MCP reader's machine client may ask for (auth ADR 0011). */
export const MCP_SCOPE = "sync:mcp"

/** The form content type the token endpoint expects, and the assertion type it answers to. */
const FORM_TYPE = "application/x-www-form-urlencoded"
const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"

/** A minted token is reused until this long before its stated expiry. */
const REFRESH_MARGIN_MS = 60_000
/** The assertion's own life: one use, a minute (auth ADR 0010, decision 1). */
const ASSERTION_LIFE_SECONDS = 60

type Cached = { readonly token: string; readonly expiresAtMs: number }
const cache = new Map<string, Cached>()

/** What the minter needs: the client identity, the relay it asks tokens for, and the host's clock, random and fetch. */
export type MachineTokenInput = {
	readonly tokenEndpoint: string
	readonly clientId: string
	readonly kid: string
	readonly seed: Uint8Array
	readonly resource: string
	readonly fetchFn?: typeof fetch
	readonly now: () => number
	readonly random: Random
}

/**
 * The relay bearer token, minted through the platform's client-credentials grant (auth ADR 0011):
 * a `private_key_jwt` assertion signed with this client's Ed25519 seed, one named resource, one
 * scope. Tokens live fifteen minutes, so the source caches one per client and mints again when it
 * is about to expire. Failures name the endpoint's status, never its body or the seed.
 */
export function machineTokenSource(input: MachineTokenInput): () => Promise<string> {
	const fetchFn = input.fetchFn ?? fetch
	const key = `${input.tokenEndpoint}|${input.clientId}|${input.kid}`
	return async () => {
		const held = cache.get(key)
		if (held !== undefined && input.now() < held.expiresAtMs - REFRESH_MARGIN_MS) return held.token
		const minted = await mint(fetchFn, input)
		cache.set(key, minted)
		return minted.token
	}
}

async function mint(
	fetchFn: typeof fetch,
	input: MachineTokenInput,
): Promise<{ token: string; expiresAtMs: number }> {
	const body = new URLSearchParams({
		grant_type: "client_credentials",
		client_id: input.clientId,
		client_assertion_type: ASSERTION_TYPE,
		client_assertion: assertionOf(input),
		resource: input.resource,
		scope: MCP_SCOPE,
	})
	const reply = await fetchFn(input.tokenEndpoint, {
		method: "POST",
		headers: { "content-type": FORM_TYPE, accept: "application/json" },
		body: body.toString(),
	})
	if (!reply.ok) throw new Error(`token endpoint answered ${reply.status}`)
	const minted = parseReply(await reply.json().catch(() => undefined))
	return { token: minted.token, expiresAtMs: input.now() + minted.expiresIn * 1000 }
}

function parseReply(body: unknown): { token: string; expiresIn: number } {
	if (body === null || typeof body !== "object") throw new Error("token endpoint reply refused")
	const { access_token: token, expires_in: expiresIn } = body as Record<string, unknown>
	if (
		typeof token !== "string" ||
		token === "" ||
		typeof expiresIn !== "number" ||
		!Number.isInteger(expiresIn) ||
		expiresIn < 1 ||
		expiresIn > 3600
	)
		throw new Error("token endpoint reply refused")
	return { token, expiresIn }
}

/** The client assertion: iss and sub are the client id, aud the token endpoint, for one minute. */
function assertionOf(input: MachineTokenInput): string {
	const now = Math.floor(input.now() / 1000)
	const header = { alg: "EdDSA", typ: "JWT", kid: input.kid }
	const payload = {
		iss: input.clientId,
		sub: input.clientId,
		aud: input.tokenEndpoint,
		iat: now,
		exp: now + ASSERTION_LIFE_SECONDS,
		jti: toHex(input.random(16)),
	}
	const head = `${toBase64url(jsonBytes(header))}.${toBase64url(jsonBytes(payload))}`
	const signature = sign({ seed: input.seed, message: new TextEncoder().encode(head) })
	return `${head}.${toBase64url(signature)}`
}

const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value))
