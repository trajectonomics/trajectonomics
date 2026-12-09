import { fromBase64url, fromHex } from "@trajectonomics/sync-core"
import type { EngineSnapshot } from "./snapshot"
import type { WaitingJson } from "./snapshot-waiting"
import { dirtyEntry, keysEntry, originsOf, recordEntry, signerOf } from "./start"
import type { BundleState, EngineState } from "./state"
import type { KeyHex, WaitingChange } from "./types"

/**
 * The secrets a device reads on each run (ADR-0095 §3): its identity's private key, its signer, its epoch
 * keys and the trust anchor of its bundles. The snapshot holds none of them.
 */
export type EngineSecrets = {
	readonly x25519: string
	readonly signer?: { readonly accountId: string; readonly ed25519Seed: string }
	readonly keys: readonly KeyHex[]
	/** The anchor of the bundles the device trusts. Read only when the snapshot records a bundle version. */
	readonly bundle?: { readonly accountId: string; readonly trustedSigningKey: string }
}

/**
 * The engine a snapshot and its secrets describe: the inverse of `snapshotOf`, so a device restarts
 * from what it saved. It throws only on a broken start: a bundle version with no anchor, or a waiting
 * change whose bytes are not base64url.
 */
export function startFromSnapshot(snapshot: EngineSnapshot, secrets: EngineSecrets): EngineState {
	return {
		me: snapshot.me,
		x25519: fromHex(secrets.x25519),
		spaceId: snapshot.spaceId,
		deviceId: snapshot.deviceId ?? undefined,
		signer: signerOf(secrets.signer),
		logState: snapshot.logState,
		entries: [...snapshot.entries],
		remembered: snapshot.remembered,
		knownHeads: [...snapshot.knownHeads],
		keys: new Map(secrets.keys.map(keysEntry)),
		records: new Map(snapshot.records.map(recordEntry)),
		clock: snapshot.clock,
		highestSeq: snapshot.highestSeq,
		firstPull: snapshot.firstPull,
		deleted: snapshot.deleted ?? false,
		bundle: bundleOf(snapshot.bundleVersion, secrets.bundle),
		held: [...snapshot.held],
		quarantined: [...snapshot.quarantined],
		waiting: snapshot.waiting.map(waitingOf),
		sync: [...snapshot.sync],
		relaySeqs: new Map(Object.entries(snapshot.relaySeqs)),
		origins: originsOf(snapshot.origins),
		dirty: new Map(snapshot.dirty.map(dirtyEntry)),
		batch: snapshot.batch === null ? undefined : [...snapshot.batch],
		cleanSincePush: snapshot.cleanSincePush,
		lastAppliedSeq: snapshot.lastAppliedSeq,
		generation: snapshot.generation,
		restore: snapshot.restore === null ? undefined : new Set(snapshot.restore),
	}
}

function bundleOf(
	version: number | null,
	anchor: EngineSecrets["bundle"],
): BundleState | undefined {
	if (version === null) return undefined
	if (anchor === undefined) throw new Error("engine start has a bundle version but no trust anchor")
	return {
		accountId: anchor.accountId,
		trustedSigningKey: fromHex(anchor.trustedSigningKey),
		lastSeenVersion: version,
	}
}

function waitingOf({ seq, blind, change }: WaitingJson): WaitingChange {
	const { blind_id, log_head, ciphertext, signature, ...rest } = change
	return {
		seq,
		blind,
		change: {
			...rest,
			blind_id: bytesOf(blind_id),
			log_head: bytesOf(log_head),
			ciphertext: bytesOf(ciphertext),
			signature: bytesOf(signature),
		},
	}
}

function bytesOf(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined)
		throw new Error("engine start holds a waiting change that is not base64url")
	return bytes
}
