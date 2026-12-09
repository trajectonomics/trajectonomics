import { applyEntry, type LogEntry, type LogState, memberOf } from "@trajectonomics/sync-core"
import { storeOf } from "./relay"
import type { SimDevice } from "./seam"
import { accountOf, addFailure, type Sim } from "./sim-types"

/** The fold of a relay log so far: the state it replays to, and the epochs each account may hold. */
type EpochCache = {
	readonly length: number
	readonly state: LogState
	readonly allowed: Map<string, Set<number>>
}

const caches = new WeakMap<Sim, Map<number, EpochCache>>()

/**
 * The key-after-leave check, after each tick: every epoch a device holds for a space must be one
 * the relay's log allows its account. The log is read from the relay's storage and folded entry by
 * entry (incrementally, cached per space and log length), so an epoch counts as allowed only when
 * an entry that starts it is followed by a state listing the account, or an `add` of the account
 * with history all is followed by a state listing it at that epoch or later.
 */
export function checkKeys(sim: Sim): void {
	for (const device of sim.devices) {
		for (const space of device.spaces()) checkCopy(sim, device, space)
	}
}

function checkCopy(sim: Sim, device: SimDevice, space: number): void {
	const held = device.epochsOf(space)
	if (held.length === 0) return
	const allowed = allowedFor(sim, space).get(accountOf(sim, device).id)
	for (const epoch of held) {
		if (allowed?.has(epoch) !== true) {
			addFailure(sim, "key-after-leave", `device ${device.index} space ${space} epoch ${epoch}`)
		}
	}
}

function allowedFor(sim: Sim, space: number): Map<string, Set<number>> {
	const bySpace = cacheOf(sim)
	const cached = bySpace.get(space)
	const head = storeOf(sim.relay, space).meta()?.state
	if (cached !== undefined && head !== undefined && cached.length === head.n + 1) {
		return cached.allowed
	}
	const entries = storeOf(sim.relay, space).logEntries(-1, Number.MAX_SAFE_INTEGER)
	const fresh = cached === undefined || entries.length < cached.length
	const folded = foldEntries(
		sim,
		space,
		entries,
		fresh ? 0 : cached.length,
		fresh ? undefined : cached.state,
		fresh ? new Map<string, Set<number>>() : cached.allowed,
	)
	if (folded.state !== undefined) {
		bySpace.set(space, { length: entries.length, state: folded.state, allowed: folded.allowed })
	}
	return folded.allowed
}

function cacheOf(sim: Sim): Map<number, EpochCache> {
	let bySpace = caches.get(sim)
	if (bySpace === undefined) {
		bySpace = new Map()
		caches.set(sim, bySpace)
	}
	return bySpace
}

/**
 * Folds the entries from `from`, applying each to the state before it and recording what it allows.
 * An entry that does not replay is `relay-log-does-not-replay` and stops the fold: a broken relay
 * log must not hide behind the epochs allowed so far.
 */
function foldEntries(
	sim: Sim,
	space: number,
	entries: readonly LogEntry[],
	from: number,
	state: LogState | undefined,
	allowed: Map<string, Set<number>>,
): { readonly state: LogState | undefined; readonly allowed: Map<string, Set<number>> } {
	let current = state
	for (let index = from; index < entries.length; index++) {
		const entry = entries[index] as LogEntry
		const step = applyEntry(current, entry, current?.space_id ?? entry.space_id)
		if (!step.ok) {
			addFailure(sim, "relay-log-does-not-replay", `space ${space} entry ${index}: ${step.problem}`)
			break
		}
		recordAllowed(allowed, entry, current?.epoch ?? 0, step.state)
		current = step.state
	}
	return { state: current, allowed }
}

/** The epochs one folded entry allows: the epoch it starts, and (for `add` history all) every epoch so far. */
function recordAllowed(
	allowed: Map<string, Set<number>>,
	entry: LogEntry,
	previousEpoch: number,
	state: LogState,
): void {
	if (entry.epoch > previousEpoch) {
		for (const member of state.members) allow(allowed, member.account_id, entry.epoch)
	}
	if (entry.kind !== "add" || entry.body["history"] !== "all") return
	const target = entry.body["account_id"]
	if (typeof target !== "string" || memberOf(state, target) === undefined) return
	for (let epoch = 1; epoch <= state.epoch; epoch++) allow(allowed, target, epoch)
}

function allow(allowed: Map<string, Set<number>>, accountId: string, epoch: number): void {
	const held = allowed.get(accountId)
	if (held === undefined) allowed.set(accountId, new Set([epoch]))
	else held.add(epoch)
}
