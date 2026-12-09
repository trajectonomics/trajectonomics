import { type LogEntry, type LogState, memberOf, resignTargets } from "@trajectonomics/sync-core"
import { raiseGeneration } from "./account-keys"
import { logStateOf } from "./device-log"
import { startLogRead } from "./device-logread"
import { finishResignPage } from "./device-resign-page"
import { sendScanPull } from "./device-resign-pull"
import { finishResignPush } from "./device-resign-push"
import { dropKeyResigns, firstResign, oweResign } from "./device-resign-queue"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import type { Reply } from "./relay"
import { roleIn, writes } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/**
 * What an accepted `remove`, or a `set-role` that takes writing away, obliges its author to
 * re-sign: the targets sync-core's `resignTargets` names from the state before the entry. A
 * `rotate` owes nothing here: it re-signs only leavers, and the sim never draws `leave`, so its
 * pending-rotation set is always empty.
 */
export function oweForAppend(space: DeviceSpace, entry: LogEntry, stateBefore: LogState): void {
	if (entry.kind !== "remove" && entry.kind !== "set-role") return
	const targets = resignTargets(stateBefore, entry)
	if (targets.length > 0) oweResign(space, entry.n, targets, "remove")
}

/**
 * The key-changes in a batch of newly read entries that replaced this device's own account's
 * Ed25519 key: each is owed a re-sign of its own rows, but only while the account still writes
 * at the head the batch ends at. A batch that ends with the account not writing drops any
 * key-change re-sign already owed.
 */
export function noteKeyChanges(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	entries: readonly LogEntry[],
	stateBefore: LogState | undefined,
): void {
	for (const entry of entries) raiseGeneration(sim, entry)
	const mine = accountOf(sim, device).id
	const before =
		stateBefore === undefined ? undefined : memberOf(stateBefore, mine)?.public_keys.ed25519
	const replaced = replacedKeyEntries(entries, mine, before)
	const state = logStateOf(sim, space)
	if (state === undefined) return
	if (!writes(roleIn(state, mine))) {
		dropKeyResigns(space)
		return
	}
	for (const n of replaced) oweResign(space, n, [mine], "key-change")
}

/** The entries in a batch at which this account's Ed25519 key was replaced, in batch order. */
function replacedKeyEntries(
	entries: readonly LogEntry[],
	mine: string,
	previousKey: string | undefined,
): number[] {
	let previous = previousKey
	const replaced: number[] = []
	for (const entry of entries) {
		const next = keyOfMine(entry, mine)
		if (entry.kind === "key-change" && entry.body["account_id"] === mine) {
			if (previous !== undefined && next !== undefined && next !== previous) replaced.push(entry.n)
		}
		if (next !== undefined) previous = next
	}
	return replaced
}

/** The Ed25519 key an entry names for this account, when the entry carries public keys for it. */
function keyOfMine(entry: LogEntry, mine: string): string | undefined {
	if (entry.body["account_id"] !== mine) return undefined
	const keys = entry.body["public_keys"] as { readonly ed25519?: string } | undefined
	return keys?.ed25519
}

/** Drops the key-change re-signs owed in a space once the account no longer writes at the head. */
export function pruneKeyResigns(sim: Sim, device: Device, space: DeviceSpace): void {
	const state = logStateOf(sim, space)
	if (state === undefined) return
	if (!writes(roleIn(state, accountOf(sim, device).id))) dropKeyResigns(space)
}

/**
 * One step of the first owed re-sign, when the device is online and nothing is in flight: read the
 * log after a stale-log refusal, or send the next scan pull. Like an owed restore, each answer
 * sends the next request at once.
 */
export function stepResign(sim: Sim, device: Device, space: DeviceSpace): void {
	if (!device.online || device.outstanding !== undefined) return
	pruneKeyResigns(sim, device, space)
	const owed = firstResign(space)
	if (owed === undefined) return
	// A push still marked in flight here was never answered (dropped, timed out, crashed, or
	// discarded while offline: nothing else clears `outstanding` mid-push), so its page is
	// unconfirmed. Restart the scan from 0 rather than continuing past it: pages the relay did
	// accept are excluded again by the scan's own filters, as on a 409.
	if (owed.phase === "push") {
		owed.cursor = 0
		owed.more = false
		owed.phase = "pull"
	}
	if (owed.waitingLog && !space.needsLog) {
		owed.waitingLog = false
		owed.cursor = 0
		owed.more = false
	}
	if (space.needsLog) {
		startLogRead(sim, device, space, sim.tick)
		return
	}
	sendScanPull(sim, device, space, owed)
}

/** The answer to a scan request, by the step the scan was on: a pull page, or a re-sign push. */
export function finishResign(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	void outstanding
	const owed = firstResign(space)
	if (owed === undefined) return
	if (owed.phase === "pull") finishResignPage(sim, device, space, reply)
	else finishResignPush(sim, device, space, reply)
}
