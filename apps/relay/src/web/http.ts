import type { CoreRequest, CoreResponse } from "../core/index"

/** The largest body the relay reads, in bytes: 6 MiB (relay ADR 0001, decision 2). */
export const MAX_BODY_BYTES = 6 * 1024 * 1024

/** A JSON answer with the given status. */
export function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}

/** The answer to a failure no handler expected: logged in full, and the body never names the cause. */
export function serverError(error: unknown): Response {
	console.error("relay: a request failed", error)
	return jsonResponse(500, { error: "internal" })
}

export type CoreRequestOptions = {
	/**
	 * Read and discard the rest of a body that runs past the limit, instead of cancelling at the limit.
	 * The Bun adapter sets this: answering `413` while the rest of the body is still unread makes it close
	 * the socket over unread bytes, and that reset can reach the client before it has read the `413`.
	 * Draining a finite body first lets the answer go out and the socket close cleanly after it.
	 */
	readonly drainBodyPastLimit?: boolean
}

/**
 * Turns a request into the core's, or into the answer the adapter gives first: `413` for a body over
 * the limit (by `content-length`, or by the bytes read), and `400 bad-json` for a body that doesn't parse.
 */
export async function coreRequestOf(
	request: Request,
	options: CoreRequestOptions = {},
): Promise<CoreRequest | Response> {
	const declared = request.headers.get("content-length")
	if (declared !== null && Number(declared) > MAX_BODY_BYTES) return tooLarge()
	const text = await readText(request, options.drainBodyPastLimit ?? false)
	if (text === undefined) return tooLarge()
	const url = new URL(request.url)
	const body = text === "" ? undefined : parsedOrUndefined(text)
	if (body === PARSE_FAILED) return jsonResponse(400, { error: "bad-json" })
	return {
		method: request.method,
		path: url.pathname,
		query: Object.fromEntries(url.searchParams),
		body,
	}
}

/** The core's answer as a response. A `101` or `204` has no body, and every other answer is JSON. */
export function responseOf(core: CoreResponse): Response {
	const headers = { ...core.headers }
	if (core.body === undefined || core.status === 204 || core.status === 101) {
		return new Response(null, { status: core.status, headers })
	}
	return new Response(JSON.stringify(core.body), {
		status: core.status,
		headers: { ...headers, "content-type": "application/json" },
	})
}

const PARSE_FAILED: unique symbol = Symbol("parse failed")

function parsedOrUndefined(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return PARSE_FAILED
	}
}

/**
 * The body as text, or `undefined` once it passes the limit. By default the reader stops there; draining
 * reads and discards the rest of the stream first, so no byte the client sent is left unread.
 */
async function readText(
	request: Request,
	drainBodyPastLimit: boolean,
): Promise<string | undefined> {
	if (request.body === null) return ""
	const reader = request.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	let pastLimit = false
	let chunk = await reader.read()
	while (!chunk.done) {
		total += chunk.value.byteLength
		if (total > MAX_BODY_BYTES) {
			if (!drainBodyPastLimit) {
				await reader.cancel()
				return undefined
			}
			pastLimit = true
			chunks.length = 0
		}
		if (!pastLimit) chunks.push(chunk.value)
		chunk = await reader.read()
	}
	if (pastLimit) return undefined
	return new TextDecoder().decode(await new Blob(chunks).arrayBuffer())
}

function tooLarge(): Response {
	return jsonResponse(413, { error: "too-large" })
}
