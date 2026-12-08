import { createHash, timingSafeEqual } from "node:crypto"
import type { JwksSource } from "../web/jwks"
import { authenticatePlatform } from "../web/platform"
import type { ServerConfig } from "./config"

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
	const result = await authenticatePlatform(bearer, config, jwks, now)
	return result.ok ? allow(result.sub) : deny(result.status)
}
