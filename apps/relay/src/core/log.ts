import { replayLog, validateLogAppend } from "@trajectonomics/sync-core"
import { envelopeOut, PAGE_SIZE } from "./encode"
import { allEntries } from "./entries"
import type { SpaceView } from "./gate"
import { logRefused } from "./lapse"
import { roleEffects } from "./membership"
import {
	badRequest,
	type CoreRequest,
	type Deps,
	type Effect,
	type Outcome,
	outcomeOf,
	refuse,
	rejected,
	reply,
} from "./request"

/** `POST /v1/spaces/{id}/log`: one membership entry the caller wrote at the head, if the log rules accept it. */
export function appendEntry(view: SpaceView, request: CoreRequest, deps: Deps): Outcome {
	const parsed = validateLogAppend(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { entry, envelopes } = parsed.value
	const { store, meta } = view
	const state = meta.state
	if (entry.author !== deps.caller) return outcomeOf(refuse(403, "forbidden"))
	if (entry.n !== state.n + 1 || entry.prev_hash !== state.head) {
		return outcomeOf(refuse(409, "not-head", { n: state.n, head: state.head }))
	}
	if (logRefused(deps, state, entry)) return outcomeOf(refuse(402, "lapsed"))
	const replay = replayLog([...allEntries(store), entry], { spaceId: meta.space_id })
	if (!replay.ok) return outcomeOf(rejected(replay.problem))
	store.appendLog(entry, envelopes, replay.state)
	const effects: Effect[] = [
		...roleEffects(meta.space_id, state.members, replay.state.members),
		{ kind: "log", space_id: meta.space_id, n: entry.n },
	]
	return outcomeOf(reply(200, { n: entry.n, head: replay.state.head }), effects)
}

/** `GET /v1/spaces/{id}/log?after=n`: up to a page of entries after `n`, the caller's envelopes among them, and the notice of a deleted space. */
export function readLog(view: SpaceView, request: CoreRequest, deps: Deps): Outcome {
	const after = afterOf(request.query["after"])
	if (after === undefined) {
		return outcomeOf(refuse(400, "bad-request", { code: "bad-integer", field: "after" }))
	}
	const { store } = view
	const page = store.logEntries(after, PAGE_SIZE + 1)
	const entries = page.slice(0, PAGE_SIZE)
	const first = entries[0]
	const last = entries.at(-1)
	const tombstone = store.tombstone()
	const envelopes =
		tombstone !== undefined || first === undefined || last === undefined
			? []
			: store.envelopesOf(deps.caller, first.n, last.n).map(envelopeOut)
	const notice = tombstone?.kind === "deleted" ? tombstone.notice : undefined
	return outcomeOf(
		reply(200, {
			entries,
			envelopes,
			more: page.length > PAGE_SIZE,
			...(notice === undefined ? {} : { notice }),
		}),
	)
}

/** The `after` query: absent is -1, and otherwise digits only, a safe integer. `undefined` for anything else. */
function afterOf(value: string | undefined): number | undefined {
	if (value === undefined) return -1
	if (!/^\d+$/.test(value)) return undefined
	const n = Number(value)
	return Number.isSafeInteger(n) ? n : undefined
}
