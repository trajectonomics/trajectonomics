import type { LogEntry, Random } from "@trajectonomics/sync-core"
import { markerOf, SALT } from "./constants"
import { evictedOf } from "./evict"
import { newMemo } from "./memo"
import { createModelDevice } from "./model-seam"
import { newNetwork } from "./network"
import { randomFrom, stream } from "./random"
import { createRelay } from "./relay"
import { decodeChange } from "./relay-decode"
import type { SimDevice } from "./seam"
import type { Acked, Sim } from "./sim-types"
import type { Bug } from "./types"
import { buildWorld, type World } from "./world"

/** A fresh run: the world from the seed, a relay with every space created, devices with no state yet, and an empty network. */
export function createSim(seed: number, bug: Bug | undefined): Sim {
	const world = buildWorld(seed)
	const memo = newMemo()
	const marker = markerOf(seed)
	const acked: Acked[] = []
	const appended: Record<string, number> = {}
	const devices = world.devices.map((spec) => createModelDevice(world, spec, bug))
	const ref: { sim: Sim | undefined } = { sim: undefined }
	const relay = createRelay({
		seed,
		world,
		marker,
		...(bug === undefined ? {} : { bug }),
		onAccept: (space, change) => {
			acked.push({ space, state: decodeChange(world, space, change) })
			if (typeof change.cause === "number" && ref.sim !== undefined) ref.sim.resigned += 1
		},
		onAppend: (space, entry) => onAppendOf(ref, world, devices, appended, space, entry),
	})
	const nonce: Random = randomFrom(stream(seed, SALT.nonces))
	const sim: Sim = {
		seed,
		bug,
		marker,
		world,
		memo,
		net: newNetwork(seed),
		nonce,
		relay,
		devices,
		acked,
		restores: [],
		restoresMatched: 0,
		failures: [],
		counts: {},
		appended,
		keyGenerations: world.accounts.map(() => 0),
		membersLost: 0,
		evictions: 0,
		resigned: 0,
		approveRefused: 0,
		evicted: () => undefined,
		realTies: 0,
		clones: 0,
		texts: 0,
		tick: 0,
		epoch: 0,
	}
	ref.sim = sim
	sim.evicted = (device, space) => evictedOf(sim, device, space)
	return sim
}

/**
 * What an appended entry does to the run: it is counted by kind, and an `add` joins the added
 * account's devices that hold no copy of the space (each takes an empty copy, as `GET /v1/me`
 * would leave it).
 */
function onAppendOf(
	ref: { sim: Sim | undefined },
	world: World,
	devices: readonly SimDevice[],
	appended: Record<string, number>,
	space: number,
	entry: LogEntry,
): void {
	appended[entry.kind] = (appended[entry.kind] ?? 0) + 1
	if (entry.kind !== "add" || ref.sim === undefined) return
	const targetId = entry.body["account_id"]
	if (typeof targetId !== "string") return
	const account = world.accounts.find((candidate) => candidate.id === targetId)
	if (account === undefined) return
	for (const device of devices) {
		if (device.account === account.index && !device.has(space)) device.join(ref.sim, space)
	}
}
