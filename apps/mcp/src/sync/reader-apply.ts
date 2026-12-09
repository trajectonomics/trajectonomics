import {
	checkChange,
	currentKeyOf,
	decryptRecord,
	type FieldValue,
	fromHex,
	mergeRecords,
	type PulledChange,
	type RecordState,
	toHex,
	verifyChange,
} from "@trajectonomics/sync-core"
import type { SpaceState } from "./store"
import { codeOf, withProblem } from "./store"

/** The map key of a record: its type and id as JSON, so no pair of names can collide. */
const keyOf = (type: string, id: string): string => JSON.stringify([type, id])

/** Applies one pulled change to the cached records: verify the author, decrypt, merge. Refusals are problems, never throws. */
export function applyPulled(state: SpaceState, change: PulledChange): SpaceState {
	try {
		return applied(state, change)
	} catch (error) {
		return withProblem(state, `change:${change.seq}:${codeOf(error)}`)
	}
}

function applied(state: SpaceState, change: PulledChange): SpaceState {
	if (state.log === null) return withProblem(state, `change:${change.seq}:no-log`)
	const problem = authorProblem(state, change)
	if (problem !== undefined) return withProblem(state, `change:${change.seq}:${problem}`)
	const keys = state.epochKeys[String(change.epoch)]
	if (keys === undefined) return withProblem(state, `change:${change.seq}:unknown-epoch`)
	const plaintext = decryptRecord({
		spaceKey: fromHex(keys.spaceKey),
		indexKey: fromHex(keys.indexKey),
		spaceId: fromHex(state.spaceId),
		epoch: change.epoch,
		blindId: change.blind_id,
		ciphertext: change.ciphertext,
	})
	const incoming: RecordState = {
		type: plaintext.type,
		id: plaintext.id,
		fields: plaintext.fields as unknown as Record<string, FieldValue>,
	}
	const existing = state.records.find(
		(record) => record.type === incoming.type && record.id === incoming.id,
	)
	const merged = existing === undefined ? checked(incoming) : mergeRecords(existing, incoming).state
	return { ...state, records: replaced(state.records, merged) }
}

/** A first version of a record, checked by merging it with its own empty fields. */
function checked(record: RecordState): RecordState {
	return mergeRecords(record, { type: record.type, id: record.id, fields: {} }).state
}

/** The signature and role test every change passes before its plaintext is trusted. */
function authorProblem(state: SpaceState, change: PulledChange): string | undefined {
	const log = state.log as NonNullable<SpaceState["log"]>
	const key = currentKeyOf(log, change.author)
	const verified =
		key !== undefined &&
		verifyChange({
			publicKey: key,
			signature: change.signature,
			spaceId: fromHex(state.spaceId),
			author: change.author,
			epoch: change.epoch,
			logHead: change.log_head,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
			cause: change.cause,
		})
	const validity = checkChange(
		{ author: change.author, logHead: toHex(change.log_head), verified },
		log,
		state.heads,
	)
	if (validity.valid) return undefined
	return key !== undefined && !verified ? "bad-signature" : "not-a-writer"
}

function replaced(records: readonly RecordState[], next: RecordState): readonly RecordState[] {
	const key = keyOf(next.type, next.id)
	const rest = records.filter((record) => keyOf(record.type, record.id) !== key)
	return [...rest, next]
}
