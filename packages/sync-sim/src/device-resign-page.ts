import {
	decryptRecord,
	type FieldValue,
	type PulledChange,
	type RecordState,
	validatePullResponse,
} from "@trajectonomics/sync-core"
import { headNOf, keysFor } from "./device-log"
import { sendScanPull } from "./device-resign-pull"
import { sendResignPush } from "./device-resign-push"
import { dropFirstResign, firstResign, restartResignAfterLog } from "./device-resign-queue"
import type { Candidate } from "./device-resign-seal"
import type { Device, DeviceSpace } from "./device-types"
import type { Reply } from "./relay"
import { addFailure, type Sim } from "./sim-types"

/**
 * One page of the scan: its candidates (rows by a target, signed at a head the device holds before
 * the entry) go out as one push. A page with none moves on from its cursor at once, and a last
 * page with none ends the re-sign. A 403 is a stale-log refusal: the log is read, then the scan
 * restarts. Any other status but 200 throws.
 */
export function finishResignPage(sim: Sim, device: Device, space: DeviceSpace, reply: Reply): void {
	const owed = firstResign(space)
	if (owed === undefined) return
	if (reply.status === 403) {
		restartResignAfterLog(sim, device, space, owed)
		return
	}
	if (reply.status !== 200) {
		throw new Error(`re-sign scan refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	}
	const page = validatePullResponse(reply.body)
	if (!page.ok) throw new Error(`re-sign scan page refused: ${page.code}`)
	owed.cursor = page.value.cursor
	owed.more = page.value.more
	const candidates = candidatesOf(sim, space, owed.targets, owed.entry, page.value.changes)
	if (candidates.length === 0) {
		if (page.value.more) sendScanPull(sim, device, space, owed)
		else dropFirstResign(space)
		return
	}
	sendResignPush(sim, device, space, owed.entry, candidates)
}

/** The rows a page re-signs: by a target, signed before the entry at a head the log holds, decrypted. */
function candidatesOf(
	sim: Sim,
	space: DeviceSpace,
	targets: readonly string[],
	entry: number,
	changes: readonly PulledChange[],
): Candidate[] {
	const found: Candidate[] = []
	for (const change of changes) {
		if (!targets.includes(change.author)) continue
		const headN = headNOf(space, change.log_head)
		if (headN < 0 || headN >= entry) continue
		const keys = keysFor(sim, space, change.epoch)
		if (keys === undefined) {
			addFailure(
				sim,
				"missing-key",
				`re-sign space ${space.index} epoch ${change.epoch} author ${change.author}`,
			)
			continue
		}
		const plain = decryptRecord({
			...keys,
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
		const record: RecordState = {
			type: plain.type,
			id: plain.id,
			fields: plain.fields as unknown as Record<string, FieldValue>,
		}
		found.push({ seq: change.seq, record })
	}
	return found
}
