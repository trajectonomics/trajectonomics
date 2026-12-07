import {
	currentKeyOf,
	fromHex,
	type PushChange,
	toBase64url,
	toHex,
	verifyChange,
} from "@trajectonomics/sync-core"
import type { SpaceView } from "./gate"
import type { SpaceStore } from "./ports"
import { type CoreResponse, type Deps, rejected } from "./request"

/** The first change in the batch that doesn't name the current epoch, a log head the space has, and a valid signature from the caller. */
export function changeProblem(
	changes: readonly PushChange[],
	view: SpaceView,
	deps: Deps,
): CoreResponse | undefined {
	for (const [index, change] of changes.entries()) {
		const problem = problemOf(change, index, view, deps)
		if (problem !== undefined) return problem
	}
	return undefined
}

function problemOf(
	change: PushChange,
	index: number,
	view: SpaceView,
	deps: Deps,
): CoreResponse | undefined {
	if (change.epoch !== view.meta.state.epoch) return rejected("wrong-epoch", { index })
	if (view.store.headN(toHex(change.log_head)) === undefined) {
		return rejected("unknown-head", { index })
	}
	return signedByCaller(change, view, deps) ? undefined : rejected("bad-signature", { index })
}

/** The change's signature under the caller's current key, with the caller as its author. */
function signedByCaller(change: PushChange, view: SpaceView, deps: Deps): boolean {
	const publicKey = currentKeyOf(view.meta.state, deps.caller)
	if (publicKey === undefined) return false
	return verifyChange({
		publicKey,
		signature: change.signature,
		spaceId: fromHex(view.meta.space_id),
		author: deps.caller,
		epoch: change.epoch,
		logHead: change.log_head,
		blindId: change.blind_id,
		ciphertext: change.ciphertext,
		cause: change.cause,
	})
}

/** The wire form of each blind id, in the batch's order, which a push refers to a record by. */
export function blindIdsOf(changes: readonly PushChange[]): string[] {
	return changes.map((change) => toBase64url(change.blind_id))
}

/** The first blind id a batch names twice, if any. */
export function duplicateOf(changes: readonly PushChange[]): string | undefined {
	const seen = new Set<string>()
	for (const id of blindIdsOf(changes)) {
		if (seen.has(id)) return id
		seen.add(id)
	}
	return undefined
}

/** The blind ids whose `base_seq` isn't the seq the store holds now (a new record's is 0). */
export function staleIdsOf(changes: readonly PushChange[], store: SpaceStore): string[] {
	return changes
		.filter((change) => (store.current(toBase64url(change.blind_id))?.seq ?? 0) !== change.base_seq)
		.map((change) => toBase64url(change.blind_id))
}
