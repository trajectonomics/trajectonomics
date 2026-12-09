/**
 * `/jwks` is the public key set the ADR promises at the host root, while Better Auth serves its
 * endpoints under `/api/auth`. The Worker rewrites the one path; everything else passes through.
 */
export const AUTH_BASE_PATH = "/api/auth"
export const JWKS_PATH = "/jwks"

/**
 * Whether a path is one Better Auth answers: everything under `/api/` and `/.well-known/`, and the
 * `/jwks` alias. The Worker routes these to the library, and the legacy-host rule keeps serving them
 * on the old host for shipped clients (ADR 0006).
 */
export function isAuthEndpointPath(pathname: string): boolean {
	return (
		pathname === JWKS_PATH || pathname.startsWith("/api/") || pathname.startsWith("/.well-known/")
	)
}

/** The path Better Auth should serve for this request: `/jwks` becomes its handler path. */
export function authHandlerPath(pathname: string): string {
	if (pathname === JWKS_PATH) return `${AUTH_BASE_PATH}/jwks`
	return pathname
}

/**
 * Whether the URL is the emergency email route (ADR 0012, decision 7). It lives on a private host: a
 * public request cannot carry that hostname, since its URL names the public host it arrived on, so
 * the route answers only through the relay's `AUTH` service binding.
 */
export function isEmergencyEmailRoute(url: URL): boolean {
	return url.hostname === "auth.internal" && url.pathname === "/internal/emergency-email"
}
