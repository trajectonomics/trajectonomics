import {
	decryptRecord,
	type FieldValue,
	type Random,
	type RecordState,
} from "@trajectonomics/sync-core"
import { markerOf, SALT } from "./constants"
import { createDevice } from "./device"
import { newMemo } from "./memo"
import { newNetwork } from "./network"
import { randomFrom, stream } from "./random"
import { createRelay, type Row } from "./relay"
import type { Acked, Sim } from "./sim-types"
import type { Bug } from "./types"
import { buildWorld, type World } from "./world"

/** A fresh run: the world from the seed, a relay, devices with empty copies, and an empty network. */
export function createSim(seed: number, bug: Bug | undefined): Sim {
	const world = buildWorld(seed)
	const memo = newMemo()
	const marker = markerOf(seed)
	const acked: Acked[] = []
	const relay = createRelay({
		world,
		memo,
		marker,
		...(bug === undefined ? {} : { bug }),
		onAccept: (space: number, row: Row) =>
			acked.push({ space, state: decodeRow(world, space, row) }),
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
		devices: world.devices.map((spec) => createDevice(world, spec, bug)),
		acked,
		failures: [],
		counts: {},
		tally: {},
		generations: world.accounts.map(() => 0),
		realTies: 0,
		clones: 0,
		texts: 0,
		tick: 0,
		epoch: 0,
	}
}

/** The plain record an acknowledged row holds, decrypted with the keys the oracle is allowed (ADR 0008). */
function decodeRow(world: World, space: number, row: Row): RecordState {
	const ring = world.keyring
	const plain = decryptRecord({
		spaceKey: ring.spaceKey(space, row.epoch),
		indexKey: ring.indexKey(space),
		spaceId: ring.spaceId(space),
		epoch: row.epoch,
		blindId: row.blind,
		ciphertext: row.ciphertext,
	})
	return {
		type: plain.type,
		id: plain.id,
		fields: plain.fields as unknown as Record<string, FieldValue>,
	}
}
