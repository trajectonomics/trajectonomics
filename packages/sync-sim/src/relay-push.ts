import {
	type CauseClaim,
	currentKeyOf,
	type PushChange,
	toHex,
	validatePush,
} from "@trajectonomics/sync-core"
import { causeMemo, type ChangeFields, verifyMemo } from "./memo"
import type { Relay, RelaySpace, Reply, Request, Row } from "./relay"
import { refuse, storeRow } from "./relay-store"
import { administers, roleIn, writes } from "./roles"
import { b64, hexOf } from "./wire"

/**
 * A push, all or nothing (ADR 0002, decision 3). The pusher must write at the relay's head, every
 * change must be in the current epoch and carry a valid signature under the pusher's current key, and
 * every `base_seq` must equal the row's current `seq` (0 for a new blind id). Otherwise the whole push
 * answers 409 with the stale blind ids. On success each change gets the next `seq`, in order.
 */
export function relayPush(relay: Relay, space: RelaySpace, request: Request, tick: number): Reply {
	const role = roleIn(space.state, request.author)
	if (!writes(role)) return refuse(403, "not-a-writer")
	const parsed = validatePush(request.push)
	if (!parsed.ok) return refuse(400, parsed.code)
	const changes = parsed.value.changes
	const problem = firstProblem(relay, space, request.author, changes)
	if (problem !== undefined) return problem
	const stale = changes.filter((change) => {
		return (space.rows.get(hexOf(change.blind_id))?.seq ?? 0) !== change.base_seq
	})
	if (stale.length > 0) {
		relay.conflicts += 1
		return { status: 409, body: { stale: stale.map((change) => b64(change.blind_id)) } }
	}
	const seqs = changes.map((change) => accept(relay, space, request.author, change, tick))
	relay.written.add(request.id)
	return { status: 200, body: { seqs } }
}

function firstProblem(
	relay: Relay,
	space: RelaySpace,
	author: string,
	changes: readonly PushChange[],
): Reply | undefined {
	const seen = new Set<string>()
	for (const change of changes) {
		const key = hexOf(change.blind_id)
		if (seen.has(key)) return refuse(400, "duplicate-change")
		seen.add(key)
		const problem = problemOf(relay, space, author, change)
		if (problem !== undefined) return problem
	}
	return undefined
}

function problemOf(
	relay: Relay,
	space: RelaySpace,
	author: string,
	change: PushChange,
): Reply | undefined {
	if (change.epoch !== space.state.epoch) return refuse(400, "bad-epoch")
	if (change.cause === "restore" && !administers(roleIn(space.state, author))) {
		return refuse(403, "not-an-administrator")
	}
	if (typeof change.cause === "number" && !causeHolds(relay, space, author, change)) {
		return refuse(403, "bad-cause")
	}
	const publicKey = currentKeyOf(space.state, author)
	if (publicKey === undefined) return refuse(403, "not-a-member")
	const ok = verifyMemo(relay.memo, publicKey, change.signature, fieldsOf(space, author, change))
	return ok ? undefined : refuse(400, "bad-signature")
}

/**
 * A numeric cause holds when the log allows it for the previous change of this blind id (ADR 0002,
 * decision 4): the previous author and the number of the head it was signed at, against this change's head.
 */
function causeHolds(relay: Relay, space: RelaySpace, author: string, change: PushChange): boolean {
	const previous = space.rows.get(hexOf(change.blind_id))
	const claim: CauseClaim = {
		cause: change.cause as number,
		pusher: author,
		previousAuthor: previous?.author ?? "",
		previousHeadN: previous === undefined ? -1 : headNumber(space, previous.logHead),
		newHeadN: headNumber(space, change.log_head),
	}
	return causeMemo(relay.memo, claim, space.log)
}

function headNumber(space: RelaySpace, head: Uint8Array): number {
	return space.heads.indexOf(toHex(head))
}

function fieldsOf(space: RelaySpace, author: string, change: PushChange): ChangeFields {
	return {
		spaceId: space.spaceId,
		author,
		epoch: change.epoch,
		logHead: change.log_head,
		blindId: change.blind_id,
		ciphertext: change.ciphertext,
		cause: change.cause,
	}
}

/**
 * Assigns the next `seq` and acknowledges the change. The oracle records every acknowledged change
 * before the answer leaves, so it sees the drop-ack bug as well: the change is acknowledged but not stored.
 */
function accept(
	relay: Relay,
	space: RelaySpace,
	author: string,
	change: PushChange,
	tick: number,
): number {
	space.seq += 1
	const row: Row = {
		blind: change.blind_id,
		seq: space.seq,
		author,
		epoch: change.epoch,
		logHead: change.log_head,
		ciphertext: change.ciphertext,
		signature: change.signature,
		...(change.cause === undefined ? {} : { cause: change.cause }),
		ackTick: tick,
	}
	relay.accepted += 1
	if (typeof change.cause === "number") relay.resigned += 1
	relay.onAccept(space.index, row)
	if (relay.accepted !== relay.dropAckAt) storeRow(relay, space, row)
	return row.seq
}
