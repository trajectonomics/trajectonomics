import type { PulledChange, PushChange } from "@trajectonomics/sync-core"
import { toBase64url, toHex } from "@trajectonomics/sync-core"
import type { RelayModes } from "./member-relay.test-support"

/** What a refused push reads and rewrites: the pack's modes, its current changes and its accepted batches. */
type RefusalCtx = {
	readonly mode: RelayModes
	readonly store: Map<string, PulledChange>
	readonly accepted: PushChange[][]
}

export function refusedOf(
	ctx: RefusalCtx,
	changes: readonly PushChange[],
	nextSeq: () => number,
):
	| {
			readonly ok: false
			readonly code: "sync_relay_refused"
			readonly status: number
			readonly error: string
			readonly detail: unknown
	  }
	| undefined {
	const first = changes[0]
	const causePush = changes.some((change) => change.cause !== undefined)
	if (ctx.mode.staleFirst && causePush && first !== undefined) {
		ctx.mode.staleFirst = false
		swapSeqs(ctx, first.blind_id, nextSeq)
		return {
			ok: false,
			code: "sync_relay_refused",
			status: 409,
			error: "stale",
			detail: { stale: [toBase64url(first.blind_id)] },
		}
	}
	if (!causePush) return undefined
	if (ctx.mode.refuseCause) return rejectedReply("unknown-head")
	if (ctx.mode.causeRefusedFirst) {
		ctx.mode.causeRefusedFirst = false
		return {
			ok: false,
			code: "sync_relay_refused",
			status: 422,
			error: "rejected",
			detail: { error: "rejected", problem: "cause-refused", index: 0 },
		}
	}
	if (
		ctx.mode.failCauseAfterFirstBatch &&
		ctx.accepted.some((batch) => batch[0]?.cause !== undefined)
	) {
		return {
			ok: false,
			code: "sync_relay_refused",
			status: 503,
			error: "unavailable",
			detail: null,
		}
	}
	return undefined
}

function rejectedReply(problem: string): {
	ok: false
	code: "sync_relay_refused"
	status: number
	error: string
	detail: Record<string, unknown>
} {
	return {
		ok: false,
		code: "sync_relay_refused",
		status: 422,
		error: "rejected",
		detail: { error: "rejected", problem },
	}
}

/** A household this account (`local`, its owner) founded, with `bob` added as a writer through the log. */

/** Moves the first blind id's `seq` onto another of its author's changes, as a rival push would. */
function swapSeqs(ctx: RefusalCtx, blindId: PushChange["blind_id"], nextSeq: () => number): void {
	const held = ctx.store.get(toHex(blindId))
	if (held === undefined) return
	const other = [...ctx.store.values()].find(
		(change) => change.seq !== held.seq && change.author === held.author,
	)
	if (other === undefined) {
		ctx.store.set(toHex(blindId), { ...held, seq: nextSeq() })
		return
	}
	ctx.store.set(toHex(blindId), { ...held, seq: other.seq })
	ctx.store.set(toHex(other.blind_id), { ...other, seq: held.seq })
}
