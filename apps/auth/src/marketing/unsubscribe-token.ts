/**
 * Where a one-click unsubscribe carries its token: the query string, a JSON body, or the URL-encoded
 * form Mail clients post. Anything else carries no token.
 */

/** The token in a JSON body, or null when the body is not an object or holds no string `t`. */
function tokenFromJson(body: unknown): string | null {
	if (typeof body !== "object" || body === null) return null
	const value = (body as Record<string, unknown>)["t"]
	return typeof value === "string" ? value : null
}

/** The token on this request, or null when it carries none. */
export async function tokenOf(request: Request): Promise<string | null> {
	const query = new URL(request.url).searchParams.get("t")
	if (query !== null) return query
	const contentType = (request.headers.get("content-type") ?? "").toLowerCase()
	if (contentType.includes("application/json")) {
		try {
			return tokenFromJson(await request.json())
		} catch {
			return null
		}
	}
	if (contentType.includes("application/x-www-form-urlencoded")) {
		return new URLSearchParams(await request.text()).get("t")
	}
	return null
}
