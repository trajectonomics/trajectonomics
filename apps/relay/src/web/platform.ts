import { type JwksSource, JwksUnavailableError } from "./jwks"
import { type TokenVerification, verifyToken } from "./token"

/** The two settings a platform token is checked against. */
export type PlatformSettings = { readonly issuer: string; readonly audience: string }

/** The account a platform token names, or why it was refused: `401` for a bad token, `503` when the issuer's keys are unavailable. */
export type PlatformAuth =
	| { readonly ok: true; readonly sub: string }
	| { readonly ok: false; readonly status: 401 | 503 }

/** Checks a platform bearer token (relay ADR 0001, decision 15). An unknown key id refetches the issuer's keys once. */
export async function authenticatePlatform(
	bearer: string | undefined,
	settings: PlatformSettings,
	jwks: JwksSource,
	now: number,
): Promise<PlatformAuth> {
	if (bearer === undefined) return { ok: false, status: 401 }
	try {
		const first = await verifyWith(bearer, settings, jwks, now, {})
		const result =
			first.ok || first.reason !== "unknown_kid"
				? first
				: await verifyWith(bearer, settings, jwks, now, { refresh: true })
		return result.ok ? { ok: true, sub: result.sub } : { ok: false, status: 401 }
	} catch (error) {
		if (error instanceof JwksUnavailableError) return { ok: false, status: 503 }
		throw error
	}
}

async function verifyWith(
	bearer: string,
	settings: PlatformSettings,
	jwks: JwksSource,
	now: number,
	options: { readonly refresh?: boolean },
): Promise<TokenVerification> {
	const { set } = await jwks.get(settings.issuer, now, options)
	return verifyToken(bearer, {
		jwks: set,
		issuer: settings.issuer,
		audience: settings.audience,
		nowSeconds: Math.floor(now / 1000),
	})
}
