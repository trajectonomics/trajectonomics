import { logStateOf } from "./device-log"
import { refuseStaleLog } from "./device-logread"
import { sendRequest } from "./device-request"
import { sendScanPull } from "./device-resign-pull"
import { dropFirstResign, firstResign, restartResignAfterLog } from "./device-resign-queue"
import { type Candidate, encodeResignChange } from "./device-resign-seal"
import type { Device, DeviceSpace } from "./device-types"
import type { Reply } from "./relay"
import { accountOf, type Sim } from "./sim-types"

/** Sends one page's candidates as one push, each re-signed with the owed entry as its cause. */
export function sendResignPush(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	entry: number,
	candidates: readonly Candidate[],
): void {
	const state = logStateOf(sim, space)
	if (state === undefined) {
		dropFirstResign(space)
		return
	}
	const account = accountOf(sim, device)
	const changes = candidates.map((candidate) =>
		encodeResignChange(sim, device, space, state, account, candidate, entry),
	)
	const owed = firstResign(space)
	if (owed !== undefined) owed.phase = "push"
	sendRequest(sim, device, space, sim.tick, {
		op: "resign",
		method: "POST",
		path: "push",
		query: {},
		body: { changes },
		keys: [],
		snapshot: new Map(),
	})
}

/**
 * The answer to a re-sign push. A 200 continues from the page's cursor until a page says no more,
 * then the re-sign is done. A 409 restarts the scan from 0. A stale-log refusal (422 `wrong-epoch`
 * or `bad-signature`) reads the log, then restarts the scan. A 403 drops the owed re-sign and reads
 * the log, as every 403 does. Anything else throws: a `cause-refused` means a bug.
 */
export function finishResignPush(sim: Sim, device: Device, space: DeviceSpace, reply: Reply): void {
	const owed = firstResign(space)
	if (owed === undefined) return
	if (reply.status === 200) {
		sim.epoch += 1
		if (owed.more) sendScanPull(sim, device, space, owed)
		else dropFirstResign(space)
		return
	}
	if (reply.status === 409) {
		owed.cursor = 0
		owed.more = false
		sendScanPull(sim, device, space, owed)
		return
	}
	if (isStaleLogReply(reply)) {
		restartResignAfterLog(sim, device, space, owed)
		return
	}
	if (reply.status === 403) {
		dropFirstResign(space)
		refuseStaleLog(sim, device, space)
		return
	}
	throw new Error(`re-sign push refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
}

/** A 422 the relay refused because the device's log is behind its own, by epoch or by signing key. */
function isStaleLogReply(reply: Reply): boolean {
	if (reply.status !== 422) return false
	const body = reply.body as { readonly problem?: unknown } | null
	return (
		body !== null &&
		typeof body === "object" &&
		(body.problem === "wrong-epoch" || body.problem === "bad-signature")
	)
}
