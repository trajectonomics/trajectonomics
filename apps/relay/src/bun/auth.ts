import { createHash, timingSafeEqual } from "node:crypto"
import type { ServerConfig } from "./config"
import { type JwksSource, JwksUnavailableError } from "./jwks"
import { type TokenVerification, verifyToken } from "./token"

/** The account a request acts as, or why it was refused: `401` for a bad credential, `503` when the issuer's keys are unavailable. */
export type Authorized =
	| { readonly ok: true; readonly accountId: string }
	| { readonly ok: false; readonly status: 401 | 503 }

const allow = (accountId: string): Authorized => ({ ok: true, accountId })
const deny = (status: 401 | 503): Authorized => ({ ok: false, status })

/** Authenticates one request under the configured mode (relay ADR 0001, decision 15). */
export async function authenticate(
	request: Request,
	config: ServerConfig,
	jwks: JwksSource,
	now: number,
): Promise<Authorized> {
	const bearer = bearerOf(request.headers.get("authorization"))
	if (config.auth === "none") return noneMode(bearer, config)
	return platformMode(bearer, config, jwks, now)
}

function bearerOf(header: string | null): string | undefined {
	return header === null ? undefined : /^bearer\s+(\S+)$/i.exec(header)?.[1]
}

/** One account; with a token configured, the token must match. Compared as digests, so the lengths match. */
function noneMode(bearer: string | undefined, config: ServerConfig): Authorized {
	if (config.token === null) return allow(config.account)
	if (bearer === undefined || !sameSecret(bearer, config.token)) return deny(401)
	return allow(config.account)
}

function sameSecret(given: string, expected: string): boolean {
	return timingSafeEqual(digest(given), digest(expected))
}

function digest(text: string): Buffer {
	return createHash("sha256").update(text).digest()
}

async function platformMode(
	bearer: string | undefined,
	config: ServerConfig,
	jwks: JwksSource,
	now: number,
): Promise<Authorized> {
	if (bearer === undefined) return deny(401)
	try {
		const first = await verifyWith(bearer, config, jwks, now, {})
		const result =
			first.ok || first.reason !== "unknown_kid"
				? first
				: await verifyWith(bearer, config, jwks, now, { refresh: true })
		return result.ok ? allow(result.sub) : deny(401)
	} catch (error) {
		if (error instanceof JwksUnavailableError) return deny(503)
		throw error
	}
}

async function verifyWith(
	bearer: string,
	config: ServerConfig,
	jwks: JwksSource,
	now: number,
	options: { readonly refresh?: boolean },
): Promise<TokenVerification> {
	const { set } = await jwks.get(config.issuer, now, options)
	return verifyToken(bearer, {
		jwks: set,
		issuer: config.issuer,
		audience: config.audience,
		nowSeconds: Math.floor(now / 1000),
	})
}
