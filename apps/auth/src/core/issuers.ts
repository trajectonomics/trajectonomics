/**
 * Every issuer a token may name: the current origin, then any legacy issuers still accepted while
 * the old host drains (ADR 0006). The value is a comma-separated list; empty entries, whitespace and
 * a repeat of the current issuer are dropped. A missing or empty list therefore accepts only the
 * current origin.
 *
 * Pure, and the same rule the data Worker applies to its own tokens (`acceptedIssuers` in
 * `apps/data/src/core/token.ts`), mirrored here because the two apps share no package.
 */
export function acceptedIssuers(current: string, legacy: string | undefined): string[] {
	const others = (legacy ?? "")
		.split(",")
		.map((issuer) => issuer.trim())
		.filter((issuer) => issuer.length > 0)
	return [...new Set([current, ...others])]
}
