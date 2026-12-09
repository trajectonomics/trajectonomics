import type { Random } from "@trajectonomics/sync-core"
import { markerOf, SALT } from "./constants"
import { newMemo } from "./memo"
import { createModelDevice } from "./model-seam"
import { newNetwork } from "./network"
import { randomFrom, stream } from "./random"
import { createRelay } from "./relay"
import { decodeChange } from "./relay-decode"
import type { Acked, Sim } from "./sim-types"
import type { Bug } from "./types"
import { buildWorld } from "./world"

/** A fresh run: the world from the seed, a relay with every space created, devices with no state yet, and an empty network. */
export function createSim(seed: number, bug: Bug | undefined): Sim {
	const world = buildWorld(seed)
	const memo = newMemo()
	const marker = markerOf(seed)
	const acked: Acked[] = []
	const relay = createRelay({
		seed,
		world,
		marker,
		...(bug === undefined ? {} : { bug }),
		onAccept: (space, change) => acked.push({ space, state: decodeChange(world, space, change) }),
	})
	const nonce: Random = randomFrom(stream(seed, SALT.nonces))
	return {
		seed,
		bug,
		marker,
		world,
		memo,
		net: newNetwork(seed),
		nonce,
		relay,
		devices: world.devices.map((spec) => createModelDevice(world, spec, bug)),
		acked,
		restores: [],
		restoresMatched: 0,
		failures: [],
		counts: {},
		realTies: 0,
		clones: 0,
		texts: 0,
		tick: 0,
		epoch: 0,
	}
}
