/** The error codes the Worker answers with, one per rule that can reject input. */
export type ErrorCode =
	| "origin_refused"
	| "missing_client_header"
	| "unsupported_media_type"
	| "length_required"
	| "too_large"
	| "unmasked_digits"
	| "rate_limited"
	| "daily_cap"
	| "unknown_field"
	| "invalid_json"
	| "invalid_request"
	| "invalid_receipt"
	| "not_found"
	| "method_not_allowed"
	| "storage_error"
	| `invalid_${string}`

const STATUS: Record<string, number> = {
	origin_refused: 403,
	missing_client_header: 400,
	unsupported_media_type: 415,
	length_required: 411,
	too_large: 413,
	unmasked_digits: 422,
	rate_limited: 429,
	daily_cap: 503,
	unknown_field: 400,
	invalid_json: 400,
	invalid_request: 400,
	invalid_receipt: 400,
	not_found: 404,
	method_not_allowed: 405,
	storage_error: 500,
}

/** The HTTP status of each error code; a schema code the table does not name is a 400. */
export function statusFor(code: ErrorCode): number {
	return STATUS[code] ?? 400
}
