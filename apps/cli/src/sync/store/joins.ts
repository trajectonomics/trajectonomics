import type { Database } from "bun:sqlite"

/**
 * A join request this device has sent (cli ADR-0095 §3; root ADR 0010, decision 2): the space, the invite it answered,
 * and what the link said about the space, so `accept` can check its log against them. `genesis` is the base64url of
 * the genesis entry's hash, as the link carries it.
 */
export type JoinRow = {
	readonly spaceId: string
	readonly inviteId: string
	readonly genesis: string
	readonly inviter: string
	readonly requestedAt: number
}

type Raw = {
	space_id: string
	invite_id: string
	genesis: string
	inviter: string
	requested_at: number
}

function rowOf(raw: Raw): JoinRow {
	return {
		spaceId: raw.space_id,
		inviteId: raw.invite_id,
		genesis: raw.genesis,
		inviter: raw.inviter,
		requestedAt: raw.requested_at,
	}
}

/** The join request this device sent for one space, or null when it sent none. */
export function readJoin(db: Database, spaceId: string): JoinRow | null {
	const raw = db.query<Raw, [string]>("SELECT * FROM sync_join WHERE space_id = ?1").get(spaceId)
	return raw === null ? null : rowOf(raw)
}

/** Every join request this device has sent and not yet accepted or cleared, in space id order. */
export function listJoins(db: Database): JoinRow[] {
	return db.query<Raw, []>("SELECT * FROM sync_join ORDER BY space_id").all().map(rowOf)
}

/** Records a join request, replacing any earlier one for the same space. */
export function writeJoin(db: Database, row: JoinRow): void {
	db.run(
		`INSERT INTO sync_join (space_id, invite_id, genesis, inviter, requested_at) VALUES (?1, ?2, ?3, ?4, ?5)
		ON CONFLICT (space_id) DO UPDATE SET invite_id = excluded.invite_id, genesis = excluded.genesis,
			inviter = excluded.inviter, requested_at = excluded.requested_at`,
		[row.spaceId, row.inviteId, row.genesis, row.inviter, row.requestedAt],
	)
}

/** Forgets a join request, once it is accepted or given up. */
export function deleteJoin(db: Database, spaceId: string): void {
	db.run("DELETE FROM sync_join WHERE space_id = ?1", [spaceId])
}

/** Keeps the wire envelopes an entry this device wrote came with, so a relay restore can append it again (sync_log). */
export function setLogEnvelopes(
	db: Database,
	spaceId: string,
	n: number,
	text: string | null,
): void {
	db.run("UPDATE sync_log SET envelopes = ?3 WHERE space_id = ?1 AND n = ?2", [spaceId, n, text])
}
