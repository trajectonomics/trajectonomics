import { equalBytes, sha256, utf8 } from "@trajectonomics/sync-core"
import type { McpConfig } from "./config"

/** The account a bearer token acts for, or `undefined`. Tokens compare as SHA-256 digests, in constant time. */
export function accountOfToken(config: McpConfig, header: string | null): string | undefined {
	const given = bearerOf(header)
	if (given === undefined) return undefined
	const digest = sha256(utf8(given))
	for (const [accountId, token] of config.tokens) {
		if (equalBytes(digest, sha256(utf8(token)))) return accountId
	}
	return undefined
}

/** The bearer token an `Authorization` header carries, or `undefined` for anything else. */
export function bearerOf(header: string | null): string | undefined {
	if (header === null) return undefined
	return /^bearer\s+(\S+)$/i.exec(header)?.[1]
}

/** Whether a header's bearer token is the shared admin secret, compared as digests in constant time. */
export function secretMatches(header: string | null, secret: string): boolean {
	const given = bearerOf(header)
	if (given === undefined) return false
	return equalBytes(sha256(utf8(given)), sha256(utf8(secret)))
}
