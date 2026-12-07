import { administers, roleIn } from "./roles"
import type { RelaySpace, Reply, Request, Row } from "./relay"
import { refuse, wireRow } from "./relay-store"

/**
 * The history a restore reads (ADR 0002, `POST …/history`): every current row and every replaced row the
 * relay keeps, each with the tick it was acknowledged. Only an owner or an admin may read it.
 */
export function relayHistory(space: RelaySpace, request: Request): Reply {
	if (!administers(roleIn(space.state, request.author))) return refuse(403, "not-an-administrator")
	const withAck = (row: Row) => ({ ...wireRow(row), ack_tick: row.ackTick })
	return {
		status: 200,
		body: {
			rows: [...space.rows.values()].map(withAck),
			history: space.history.map(withAck),
		},
	}
}
