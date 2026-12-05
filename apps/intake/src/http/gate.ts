import type { ErrorCode } from "../core/errors"
import { CLIENT_HEADER_PATTERN } from "../core/schema"
import type { Env } from "../env"
import { errorResponse } from "./responses"

/** What a route's body is allowed to be, exactly. */
export type ContentType = "json" | "multipart"

/** Which rate limiter a public route uses. */
export type LimitKind = "submit" | "receipt"

/** Either the gate let the request through, or it built the refusal. */
export type GateResult = { ok: true } | { ok: false; response: Response }

const MULTIPART = /^multipart\/form-data; boundary=(?:"[^"]{1,70}"|[^\s;]{1,70})$/

function refused(code: ErrorCode): GateResult {
	return { ok: false, response: errorResponse(code) }
}

function contentTypeOk(request: Request, expected: ContentType): boolean {
	const contentType = request.headers.get("content-type")
	if (expected === "json") return contentType === "application/json"
	return contentType !== null && MULTIPART.test(contentType)
}

function lengthError(request: Request, limit: number): ErrorCode | null {
	const raw = request.headers.get("content-length")
	if (raw === null || !/^\d+$/.test(raw)) return "length_required"
	if (Number(raw) > limit) return "too_large"
	return null
}

function clientIp(request: Request): string {
	return request.headers.get("cf-connecting-ip") ?? "unknown"
}

/**
 * The public gate, before any body is read: no `Origin`, a native `X-Intake-Client`, the exact
 * content type, a declared length within the route's cap, then the rate limit.
 */
export async function publicGate(
	request: Request,
	env: Env,
	options: { contentType: ContentType; limit: number; limiter: LimitKind },
): Promise<GateResult> {
	if (request.headers.has("origin")) return refused("origin_refused")
	const client = request.headers.get("x-intake-client")
	if (client === null || !CLIENT_HEADER_PATTERN.test(client)) {
		return refused("missing_client_header")
	}
	if (!contentTypeOk(request, options.contentType)) return refused("unsupported_media_type")
	const tooLarge = lengthError(request, options.limit)
	if (tooLarge !== null) return refused(tooLarge)
	const limiter = options.limiter === "submit" ? env.SUBMIT_LIMIT : env.RECEIPT_LIMIT
	const outcome = await limiter.limit({ key: clientIp(request) })
	if (!outcome.success) return refused("rate_limited")
	return { ok: true }
}

/** The internal gate: no client header and no rate limit, but still JSON with a declared length. */
export async function internalGate(request: Request, limit: number): Promise<GateResult> {
	if (request.headers.has("origin")) return refused("origin_refused")
	if (request.headers.get("content-type") !== "application/json") {
		return refused("unsupported_media_type")
	}
	const tooLarge = lengthError(request, limit)
	if (tooLarge !== null) return refused(tooLarge)
	return { ok: true }
}
