import { jsonResponse } from "../web/http"

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"])

/**
 * Refuses a request a relay with no token must not serve: a `Host` that is not its own machine, or any
 * `Origin`. A web page reaches it only through DNS rebinding or a cross-site request, and both carry
 * one of these (relay ADR 0001, decision 15). `undefined` admits the request.
 */
export function loopbackRefusal(request: Request): Response | undefined {
	if (!isLoopbackHost(request.headers.get("host"))) {
		return jsonResponse(403, { error: "forbidden-host" })
	}
	if (request.headers.has("origin")) return jsonResponse(403, { error: "forbidden-origin" })
	return undefined
}

/** Whether a `Host` value names this machine, with or without a port: `127.0.0.1:8787`, `localhost`, `[::1]:8787`. */
export function isLoopbackHost(host: string | null): boolean {
	const name = host?.match(/^(\[[^\]]*\]|[^:]*)(:\d*)?$/)?.[1]?.toLowerCase()
	return name !== undefined && LOOPBACK_NAMES.has(name)
}
