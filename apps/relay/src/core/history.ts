import { historyOut, PAGE_SIZE } from "./encode"
import type { SpaceView } from "./gate"
import { badRequest, type CoreRequest, type Outcome, outcomeOf, reply } from "./request"

type Parsed =
	| { ok: true; value: { since: number; cursor: number } }
	| { ok: false; code: string; field: string }

/** `POST /v1/spaces/{id}/history`: the replaced changes the relay keeps, after `since`, in the order they were replaced. */
export function historyChanges(view: SpaceView, request: CoreRequest): Outcome {
	const parsed = parseHistory(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { since, cursor } = parsed.value
	const rows = view.store.history(since, cursor, PAGE_SIZE + 1)
	const page = rows.slice(0, PAGE_SIZE)
	return outcomeOf(
		reply(200, {
			changes: page.map(historyOut),
			cursor: page.at(-1)?.history_id ?? cursor,
			more: rows.length > PAGE_SIZE,
		}),
	)
}

/** The body holds exactly `since` and `cursor`, each a non-negative safe integer. */
function parseHistory(value: unknown): Parsed {
	if (!isRecord(value) || Object.keys(value).sort().join() !== "cursor,since") {
		return { ok: false, code: "bad-field", field: "history" }
	}
	const { since, cursor } = value
	if (!nonNegative(since)) return { ok: false, code: "bad-integer", field: "since" }
	if (!nonNegative(cursor)) return { ok: false, code: "bad-integer", field: "cursor" }
	return { ok: true, value: { since, cursor } }
}

const nonNegative = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 0

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
