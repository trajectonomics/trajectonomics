import { fail, integerOf, isFailure, recordWith, type WireResult } from "./wire-fields"
import { WIRE_LIMITS } from "./wire-limits"

/** A `POST /v1/spaces/{id}/pull` body: changes after `cursor`, at most `limit` of them. */
export type PullRequest = { readonly cursor: number; readonly limit: number }

/** Checks a pull request. A page holds from 1 to `WIRE_LIMITS.pullPage` changes. */
export function validatePull(input: unknown): WireResult<PullRequest> {
	const body = recordWith(input, ["cursor", "limit"], [], "pull")
	if (isFailure(body)) return body
	const cursor = integerOf(body["cursor"], "cursor")
	if (isFailure(cursor)) return cursor
	const limit = body["limit"]
	const fits =
		typeof limit === "number" &&
		Number.isSafeInteger(limit) &&
		limit >= 1 &&
		limit <= WIRE_LIMITS.pullPage
	return fits ? { ok: true, value: { cursor, limit: limit as number } } : fail("bad-limit", "limit")
}
