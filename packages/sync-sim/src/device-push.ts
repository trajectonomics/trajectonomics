import { canonicalize, type JsonValue, type RecordState } from "@trajectonomics/sync-core"
import { keysFor, logStateOf } from "./device-log"
import { refuseStaleLog, startLogRead } from "./device-logread"
import { blockedByWaiting } from "./device-push-waiting"
import { sendRequest } from "./device-request"
import { encodeChange } from "./device-seal"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import type { Reply } from "./relay"
import { roleIn, writes } from "./roles"
import { accountOf, addFailure, type Sim } from "./sim-types"

/**
 * Sends one push of every dirty record not blocked by a waiting change (ADR 0002, decision 3).
 * Each record is encrypted at the device's epoch, signed at its log head, and carries the
 * `base_seq` it was based on. A record a denied pull left behind carries `cause: restore`, which
 * the relay checks against the pusher's role.
 */
export function startPush(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	if (space.dirty.size === 0) return
	if (space.needsLog) {
		startLogRead(sim, device, space, tick)
		return
	}
	const state = logStateOf(sim, space)
	const account = accountOf(sim, device)
	if (state === undefined || !writes(roleIn(state, account.id))) return
	if (keysFor(sim, space, state.epoch) === undefined) {
		addFailure(
			sim,
			"missing-key",
			`device ${device.index} space ${space.index} epoch ${state.epoch}`,
		)
		return
	}
	// A record with a waiting change is left out: pushing over it could lose the version the relay
	// holds for it, so it stays dirty until a re-sign supersedes the waiting change.
	const keys = [...space.dirty.keys()]
		.sort()
		.filter((key) => !blockedByWaiting(sim, space, state, key))
	if (keys.length === 0) return
	const snapshot = new Map<string, string>()
	const changes = keys.map((key) => {
		const record = space.records.get(key) as RecordState
		const content = canonicalize(record.fields as unknown as JsonValue)
		snapshot.set(key, content)
		return encodeChange(sim, { device, space, state, account, key, record, content })
	})
	sendRequest(sim, device, space, tick, {
		op: "push",
		method: "POST",
		path: "push",
		query: {},
		body: { changes },
		keys,
		snapshot,
	})
}

/** The plan, the size cap and the hourly limit refuse a push before anything is written (relay ADR 0001). */
const REFUSED_BEFORE_WRITE = new Set([402, 413, 429])

/**
 * The answer to a push. A 200 sets each record's base to the `seq` the relay gave it, and clears the
 * dirty flag of a record that did not change since it was sent. A 409 keeps every record dirty, and
 * drops the device's clean pull, so it pulls before it pushes again. A 422 `wrong-epoch` or
 * `bad-signature` (signed under a key the relay no longer lists, after a key-change), or a 403,
 * means the device's log is stale: nothing was written, so the records stay dirty and the log is read
 * before anything else. A 402, 413 or 429 wrote nothing, so the device treats it as a lost answer:
 * everything stays dirty, nothing advances, nothing throws. Any other status throws, so a real
 * refusal shows as an exception.
 */
export function finishPush(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	if (reply.status === 409) {
		space.cleanEpoch = undefined
		return
	}
	if (REFUSED_BEFORE_WRITE.has(reply.status)) return
	if (isStaleLogRefusal(reply)) {
		refuseStaleLog(sim, device, space)
		return
	}
	const seqs = (reply.body as { readonly seqs?: readonly number[] }).seqs
	if (reply.status !== 200 || seqs === undefined) {
		throw new Error(`push refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	}
	sim.epoch += 1
	outstanding.keys.forEach((key, index) => {
		space.baseSeq.set(key, seqs[index] as number)
		const record = space.records.get(key)
		const now =
			record === undefined ? undefined : canonicalize(record.fields as unknown as JsonValue)
		if (now !== undefined && now === outstanding.snapshot.get(key)) space.dirty.delete(key)
	})
}

/** A push the relay refused because the device's log is behind its own: `422 wrong-epoch` or `bad-signature`, or `403` forbidden. */
function isStaleLogRefusal(reply: Reply): boolean {
	if (reply.status === 403) return true
	if (reply.status !== 422) return false
	const body = reply.body as { readonly problem?: unknown } | null
	return (
		body !== null &&
		typeof body === "object" &&
		(body.problem === "wrong-epoch" || body.problem === "bad-signature")
	)
}
