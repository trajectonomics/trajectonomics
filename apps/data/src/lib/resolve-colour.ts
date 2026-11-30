/**
 * A CSS value that may name Theme roles, resolved through `lookup` (the page's computed custom
 * properties in the browser) to a concrete paint. A cycle or an unknown role with no fallback
 * returns the value as written.
 */
export function resolveColour(
	value: string,
	lookup: (role: string) => string,
	seen: ReadonlySet<string> = new Set(),
): string {
	const match = /^\s*var\(\s*(--[\w-]+)\s*(?:,\s*(.*?))?\)\s*$/.exec(value)
	if (match === null) return value.trim()
	const roleName = match[1]
	if (roleName === undefined || seen.has(roleName)) return value.trim()
	const nextSeen = new Set(seen).add(roleName)
	const role = lookup(roleName).trim()
	if (role !== "") return resolveColour(role, lookup, nextSeen)
	const fallback = match[2]?.trim() ?? ""
	return fallback === "" ? value.trim() : resolveColour(fallback, lookup, nextSeen)
}
