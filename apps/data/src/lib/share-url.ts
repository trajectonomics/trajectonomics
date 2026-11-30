/** Parameters a shared Limits link may carry; every other query parameter and the hash are dropped. */
const ALLOWED = ["limits", "window", "unit", "plans", "models", "asOf"] as const

/**
 * A clean share link: the original address with only the chart's own parameters, and no fragment.
 * Pure: no DOM, no clock. The caller reads `location.href` when the link is needed.
 */
export function shareUrl(href: string): string {
	const withoutHash = href.split("#", 1)[0] ?? ""
	const queryAt = withoutHash.indexOf("?")
	if (queryAt === -1) return withoutHash
	const base = withoutHash.slice(0, queryAt)
	const incoming = new URLSearchParams(withoutHash.slice(queryAt + 1))
	const kept = new URLSearchParams()
	for (const key of ALLOWED) {
		for (const value of incoming.getAll(key)) kept.append(key, value)
	}
	const search = kept.toString()
	return search === "" ? base : `${base}?${search}`
}
