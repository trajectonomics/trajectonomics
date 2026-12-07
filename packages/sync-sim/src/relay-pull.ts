import { validatePull } from "@trajectonomics/sync-core"
import type { RelaySpace, Reply, Request } from "./relay"
import { refuse, wireRow } from "./relay-store"
import { roleIn } from "./roles"

/**
 * A pull page: changes after `cursor` in ascending `seq`, at most `limit` of them, with the log
 * entries after the caller's own log length (ADR 0002, decision 5). This is the one answer for both
 * `GET …/log` and `POST …/pull`, so the wire bodies of the two calls are carried in one message.
 */
export function relayPull(space: RelaySpace, request: Request): Reply {
	if (roleIn(space.state, request.author) === undefined) return refuse(403, "not-a-member")
	const parsed = validatePull(request.pull)
	if (!parsed.ok) return refuse(400, parsed.code)
	const { cursor, limit } = parsed.value
	const logAfter = request.logAfter ?? 0
	const pending = [...space.rows.values()]
		.filter((row) => row.seq > cursor)
		.sort((a, b) => a.seq - b.seq)
	const page = pending.slice(0, limit)
	return {
		status: 200,
		body: {
			log: space.log.slice(logAfter),
			page: {
				changes: page.map(wireRow),
				cursor: page.at(-1)?.seq ?? cursor,
				more: pending.length > page.length,
			},
		},
	}
}
