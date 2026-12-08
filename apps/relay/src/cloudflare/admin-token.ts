/** The part of WebCrypto a token check uses. A Worker's `SubtleCrypto` also has `timingSafeEqual`. */
export type TokenSubtle = Pick<SubtleCrypto, "digest"> & {
	timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean
}

const encoder = new TextEncoder()

/** The bearer token a request presents, or `undefined`. */
export function bearerOf(request: Request): string | undefined {
	return /^bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]
}

/**
 * Whether the presented token is the expected one, in constant time: both are hashed first, so the comparison
 * always sees two digests of the same length, and `timingSafeEqual` runs on those.
 */
export async function tokenMatches(
	presented: string | undefined,
	expected: string,
	// The Workers runtime adds `timingSafeEqual` to `crypto.subtle`; the lib types do not declare it.
	subtle: TokenSubtle = crypto.subtle as unknown as TokenSubtle,
): Promise<boolean> {
	if (presented === undefined) return false
	const given = await subtle.digest("SHA-256", encoder.encode(presented))
	const wanted = await subtle.digest("SHA-256", encoder.encode(expected))
	return subtle.timingSafeEqual(given, wanted)
}
