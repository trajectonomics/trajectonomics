/** The host with no DNS that only auth's service binding reaches (ADR 0001, decision 5). */
export const INTERNAL_HOST = "intake.internal"

export type PublicRouteKind =
	| "health"
	| "feedback"
	| "donation"
	| "receipt_status"
	| "receipt_delete"
export type InternalRouteKind = "attach" | "internal_list" | "internal_delete" | "forget"

/** What the Worker answers for one request; `src/http/router.ts` turns it into a Response. */
export type Route =
	| { kind: PublicRouteKind | InternalRouteKind }
	| { kind: "not_found" }
	| { kind: "method_not_allowed"; allow: string }

/** The parts of a request that decide the route; hostnames arrive lowercased from `URL`. */
export type RouteInput = {
	hostname: string
	pathname: string
	method: string
}

const PUBLIC_ROUTES: Record<string, { kind: PublicRouteKind; method: string }> = {
	"/health": { kind: "health", method: "GET" },
	"/v1/feedback": { kind: "feedback", method: "POST" },
	"/v1/donations": { kind: "donation", method: "POST" },
	"/v1/receipts/status": { kind: "receipt_status", method: "POST" },
	"/v1/receipts/delete": { kind: "receipt_delete", method: "POST" },
}

const INTERNAL_ROUTES: Record<string, InternalRouteKind> = {
	"/internal/v1/attach": "attach",
	"/internal/v1/list": "internal_list",
	"/internal/v1/delete": "internal_delete",
	"/internal/v1/forget": "forget",
}

function internalRoute(input: RouteInput): Route {
	const kind = INTERNAL_ROUTES[input.pathname]
	if (kind === undefined) return { kind: "not_found" }
	if (input.method !== "POST") return { kind: "method_not_allowed", allow: "POST" }
	return { kind }
}

function publicRoute(input: RouteInput): Route {
	const route = PUBLIC_ROUTES[input.pathname]
	if (route === undefined) return { kind: "not_found" }
	if (input.method !== route.method) return { kind: "method_not_allowed", allow: route.method }
	return { kind: route.kind }
}

/**
 * The internal host answers the internal routes and nothing else; every other host refuses
 * `/internal/*` with `not_found`, never a redirect, because a redirect would turn a POST into a GET.
 */
export function routeRequest(input: RouteInput): Route {
	if (input.hostname === INTERNAL_HOST) return internalRoute(input)
	if (input.pathname.startsWith("/internal/")) return { kind: "not_found" }
	return publicRoute(input)
}
