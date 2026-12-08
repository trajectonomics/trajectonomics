import { drawBytes, memberOf, replayLog, toHex, validateLogAppend } from "@trajectonomics/sync-core"
import { roleEffects } from "./membership"
import { badRequest, type Deps, type Outcome, outcomeOf, refuse, rejected } from "./request"

/** `POST /v1/spaces`: a genesis entry the caller authored, with its envelopes. The space id is the entry's. */
export function createSpace(body: unknown, deps: Deps): Outcome {
	const parsed = validateLogAppend(body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { entry, envelopes } = parsed.value
	if (entry.author !== deps.caller) return outcomeOf(refuse(403, "forbidden"))
	const store = deps.storage.space(entry.space_id)
	if (store.meta() !== undefined || store.tombstone() !== undefined) {
		return outcomeOf(refuse(409, "space-exists"))
	}
	if (!deps.plan.statusOf(deps.caller, deps.now).covered) return outcomeOf(refuse(402, "lapsed"))
	const replay = replayLog([entry], { spaceId: entry.space_id })
	if (!replay.ok) return outcomeOf(rejected(replay.problem))
	const generation = toHex(drawBytes(deps.random, 16))
	store.create(
		{
			space_id: entry.space_id,
			generation,
			seq: 0,
			bytes: 0,
			state: replay.state,
			created_at: deps.now,
		},
		entry,
		envelopes.filter((envelope) => memberOf(replay.state, envelope.recipient) !== undefined),
	)
	return outcomeOf(
		{ status: 201, body: { generation }, headers: { "Sync-Generation": generation } },
		roleEffects(entry.space_id, [], replay.state.members),
	)
}
