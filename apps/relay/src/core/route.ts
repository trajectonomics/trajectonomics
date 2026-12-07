import { type CoreRequest, type CoreResponse, refuse } from "./request"

export type SpaceOp = "log-read" | "log-append" | "pull" | "live" | "push" | "history" | "delete"

export type Target =
	| { readonly kind: "me" }
	| { readonly kind: "keys" }
	| { readonly kind: "create" }
	| { readonly kind: "space"; readonly spaceId: string; readonly op: SpaceOp }

export type Routed = { readonly target: Target } | { readonly response: CoreResponse }

const SPACE_ID = /^[0-9a-f]{32}$/

/** The methods each space call takes (relay ADR 0001, decision 4), keyed by the path segment after the id. */
const OPS = new Map<string, Map<string, SpaceOp>>([
	[
		"log",
		new Map([
			["GET", "log-read"],
			["POST", "log-append"],
		]),
	],
	["pull", new Map([["POST", "pull"]])],
	["push", new Map([["POST", "push"]])],
	["history", new Map([["POST", "history"]])],
	["live", new Map([["GET", "live"]])],
])

const notFound = (): Routed => ({ response: refuse(404, "not-found") })
const notAllowed = (): Routed => ({ response: refuse(405, "method-not-allowed") })

/** Maps a request to the call it makes. An unknown path is `404`, a known path with another method `405`. */
export function routeOf(request: CoreRequest): Routed {
	const [empty, version, head, ...rest] = request.path.split("/")
	if (empty !== "" || version !== "v1") return notFound()
	if (head === "me") return meRoute(request.method, rest)
	if (head === "spaces") return spacesRoute(request.method, rest)
	return notFound()
}

function meRoute(method: string, rest: readonly string[]): Routed {
	if (rest.length === 0) return method === "GET" ? { target: { kind: "me" } } : notAllowed()
	if (rest.length === 1 && rest[0] === "keys") {
		return method === "PUT" ? { target: { kind: "keys" } } : notAllowed()
	}
	return notFound()
}

function spacesRoute(method: string, rest: readonly string[]): Routed {
	if (rest.length === 0) return method === "POST" ? { target: { kind: "create" } } : notAllowed()
	const [spaceId, op] = rest
	if (spaceId === undefined || !SPACE_ID.test(spaceId)) return notFound()
	if (op === undefined) return deleteRoute(spaceId, method)
	return rest.length === 2 ? opRoute(spaceId, op, method) : notFound()
}

function deleteRoute(spaceId: string, method: string): Routed {
	return method === "DELETE" ? spaceRoute(spaceId, "delete") : notAllowed()
}

function opRoute(spaceId: string, op: string, method: string): Routed {
	const spaceOp = OPS.get(op)?.get(method)
	if (spaceOp !== undefined) return spaceRoute(spaceId, spaceOp)
	return OPS.has(op) ? notAllowed() : notFound()
}

function spaceRoute(spaceId: string, op: SpaceOp): Routed {
	return { target: { kind: "space", spaceId, op } }
}
