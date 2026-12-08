/**
 * The test-only caller of the relay's `CanaryScan` entrypoint (ADR 0003, decision 4). `POST /scan` with `{needles}`
 * calls the entrypoint through its service binding and answers its result as JSON, or `500` with the error's name and
 * message. Every other request goes to the relay's own `fetch`, so the integration test drives both on one port.
 */

/** The entrypoint's method: its needles are unknown here, so the caller can send a bad one and see it refused. */
type Scanner = { scan(needles: unknown): Promise<unknown> }
type Env = {
	readonly RELAY: Scanner
	readonly RELAY_HTTP: { fetch(request: Request): Promise<Response> }
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const path = new URL(request.url).pathname
		if (request.method === "POST" && path === "/scan") return scanOf(request, env)
		return env.RELAY_HTTP.fetch(request)
	},
}

async function scanOf(request: Request, env: Env): Promise<Response> {
	const body: unknown = await request.json()
	const needles =
		typeof body === "object" && body !== null && "needles" in body ? body.needles : undefined
	try {
		return Response.json(await env.RELAY.scan(needles))
	} catch (error) {
		const detail = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"
		return Response.json({ error: "scan-failed", detail }, { status: 500 })
	}
}
