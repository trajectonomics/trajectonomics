import type { ErrorCode } from "../core/errors"

/** Reads the body through a counting reader; `Content-Length` never decides the limit. */
export async function readBody(request: Request, limit: number): Promise<Uint8Array | null> {
	if (request.body === null) return new Uint8Array(0)
	const reader = request.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	try {
		for (;;) {
			const { done, value } = await reader.read()
			if (done) break
			total += value.byteLength
			if (total > limit) {
				await reader.cancel()
				return null
			}
			chunks.push(value)
		}
	} finally {
		reader.releaseLock()
	}
	const bytes = new Uint8Array(total)
	let offset = 0
	for (const chunk of chunks) {
		bytes.set(chunk, offset)
		offset += chunk.byteLength
	}
	return bytes
}

/** A parsed JSON body, or the code that refused it. */
export type JsonRead = { ok: true; value: unknown } | { ok: false; code: ErrorCode }

/** Reads and parses a JSON body under the same hard cap. */
export async function readJson(request: Request, limit: number): Promise<JsonRead> {
	const bytes = await readBody(request, limit)
	if (bytes === null) return { ok: false, code: "too_large" }
	try {
		return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) }
	} catch {
		return { ok: false, code: "invalid_json" }
	}
}

/** A parsed multipart body, or the code that refused it. */
export type MultipartRead = { ok: true; form: FormData } | { ok: false; code: ErrorCode }

/**
 * Reads the multipart body under the hard cap, then parses those bytes only: a client cannot
 * stream past the cap through `request.formData()`.
 */
export async function readMultipart(request: Request, limit: number): Promise<MultipartRead> {
	const bytes = await readBody(request, limit)
	if (bytes === null) return { ok: false, code: "too_large" }
	const contentType = request.headers.get("content-type") ?? ""
	try {
		const form = await new Response(bytes, {
			headers: { "content-type": contentType },
		}).formData()
		return { ok: true, form }
	} catch {
		return { ok: false, code: "invalid_request" }
	}
}
