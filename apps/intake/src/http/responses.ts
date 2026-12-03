import type { ErrorCode } from "../core/errors"
import { statusFor } from "../core/errors"
import { RETRY_AFTER_SECONDS } from "../core/limits"

const NO_STORE = { "cache-control": "no-store" }

/** A JSON response; every response the Worker sends is never cached. */
export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
	const headers = new Headers(NO_STORE)
	headers.set("content-type", "application/json; charset=utf-8")
	for (const [name, value] of Object.entries(extra)) headers.set(name, value)
	return new Response(JSON.stringify(body), { status, headers })
}

/** An error body `{ "error": "<code>" }` with the code's status. */
export function errorResponse(code: ErrorCode): Response {
	const headers: Record<string, string> = {}
	if (code === "daily_cap") headers["retry-after"] = String(RETRY_AFTER_SECONDS)
	return json({ error: code }, statusFor(code), headers)
}

/** A 405 that names the one method the route accepts. */
export function methodNotAllowed(allow: string): Response {
	return json({ error: "method_not_allowed" }, 405, { allow })
}

/** A 404 that is also the answer for every `/internal/*` path on a public host. */
export function notFound(): Response {
	return json({ error: "not_found" }, 404)
}
