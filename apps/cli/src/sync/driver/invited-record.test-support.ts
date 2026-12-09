import {
	formatClock,
	fromBase64url,
	type Identity,
	type LogEntry,
	type PulledChange,
	toHex,
} from "@trajectonomics/sync-core"
import { startEngine, step } from "../engine"
import type { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"

/** The inviter's sealed `sync.space` change, built by its own engine over the whole log, recorded at seq 1. */
export async function spaceRecordChanges(
	inviter: Identity,
	made: Awaited<ReturnType<typeof newPersonalSpace>>,
	entries: readonly LogEntry[],
): Promise<PulledChange[]> {
	const deviceId = "00000000000000aa"
	const now = Date.parse("2026-01-02T00:00:00.000Z")
	let state = startEngine({
		me: "inviter",
		x25519: toHex(inviter.x25519Private),
		spaceId: made.spaceId,
		log: entries,
		keys: [{ epoch: 1, spaceKey: toHex(made.spaceKey), indexKey: toHex(made.indexKey) }],
		records: [],
		highestSeq: 0,
		firstPull: true,
		clock: formatClock({ ms: 0, counter: 0, device: deviceId }),
		bundle: {
			accountId: "inviter",
			trustedSigningKey: toHex(inviter.ed25519Public),
			lastSeenVersion: 1,
		},
		signer: { accountId: "inviter", ed25519Seed: toHex(inviter.ed25519Seed) },
		deviceId,
		generation: null,
	})
	const deps = { nowMs: now, random: cryptoRandom }
	for (const [field, value] of [
		["name", "Home"],
		["kind", "household"],
	] as const) {
		;[state] = await step(
			state,
			{ client: "edit", type: "sync.space", id: "space", field, value, atMs: now },
			deps,
		)
	}
	const [, out] = await step(state, { client: "prepare-push" }, deps)
	return (out.push?.changes ?? []).map((change, index) => ({
		seq: index + 1,
		blind_id: bytesOf(change.blind_id),
		epoch: change.epoch,
		author: "inviter",
		log_head: bytesOf(change.log_head),
		ciphertext: bytesOf(change.ciphertext),
		signature: bytesOf(change.signature),
	}))
}

function bytesOf(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined)
		throw new Error("the fixture's change holds a field that is not base64url")
	return bytes
}
