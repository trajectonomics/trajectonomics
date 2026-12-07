import { entryHash, toHex, validateLogAppend } from "@trajectonomics/sync-core"
import { replayMemo } from "./memo"
import type { Relay, RelaySpace, Reply, Request } from "./relay"
import { refuse } from "./relay-store"

/**
 * A membership entry (ADR 0004, decision 2, `POST …/log`). It is accepted only when it chains to the relay's
 * head (else 409), and when the log with it replays (else 403 with the problem). The entry's envelopes must
 * hash to its `envelopes_hash`, which the wire check does. The entry's JSON is scanned for the run's marker.
 */
export function relayLog(relay: Relay, space: RelaySpace, request: Request): Reply {
	const parsed = validateLogAppend(request.log)
	if (!parsed.ok) return refuse(400, parsed.code)
	const { entry } = parsed.value
	if (entry.prev_hash !== space.state.head) return refuse(409, "conflict")
	const result = replayMemo(relay.memo, [...space.log, entry], toHex(space.spaceId))
	if (!result.ok) return refuse(403, result.problem)
	space.log.push(entry)
	space.heads.push(toHex(entryHash(entry)))
	space.state = result.state
	if (JSON.stringify(entry).includes(relay.marker)) relay.leaks.push(`space ${space.index} log`)
	return { status: 200, body: { n: entry.n } }
}
