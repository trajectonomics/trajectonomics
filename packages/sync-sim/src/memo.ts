import {
	type CauseClaim,
	changeMessage,
	checkCause,
	type LogEntry,
	type ReplayResult,
	sha256,
	signChange,
	verifyChange,
} from "@trajectonomics/sync-core"
import { logKey } from "./log-key"
import { hexOf } from "./wire"

/** The signed fields of a change, as `changeMessage` takes them. */
export type ChangeFields = {
	readonly spaceId: Uint8Array
	readonly author: string
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly blindId: Uint8Array
	readonly ciphertext: Uint8Array
	readonly cause: number | "restore" | undefined
}

/**
 * Run-scoped memos. Each one returns the verdict the real function would, and saves time that a run
 * measures as the cost of a pure call: a signature verification (1.5 ms), a log replay (9.5 ms for
 * five entries) and a cause check. A verdict is keyed by everything it depends on, so a hit can only
 * repeat an answer the function would give again.
 */
export type Memo = {
	readonly verdicts: Map<string, boolean>
	readonly replays: Map<string, ReplayResult>
	readonly causes: Map<string, boolean>
}

export function newMemo(): Memo {
	return { verdicts: new Map(), replays: new Map(), causes: new Map() }
}

/** Each signed change is verified once per distinct (key, signature, message). A run signs its changes, so it pre-seeds the verdict. */
function verdictKey(publicKey: Uint8Array, signature: Uint8Array, fields: ChangeFields): string {
	return `${hexOf(publicKey)}|${hexOf(signature)}|${hexOf(sha256(changeMessage(fields)))}`
}

export function verifyMemo(
	memo: Memo,
	publicKey: Uint8Array,
	signature: Uint8Array,
	fields: ChangeFields,
): boolean {
	const key = verdictKey(publicKey, signature, fields)
	const known = memo.verdicts.get(key)
	if (known !== undefined) return known
	const verdict = verifyChange({ publicKey, signature, ...fields })
	memo.verdicts.set(key, verdict)
	return verdict
}

/** Signs a change and records that its signature verifies, so the relay and the devices skip the check. */
export function signMemo(
	memo: Memo,
	seed: Uint8Array,
	publicKey: Uint8Array,
	fields: ChangeFields,
): Uint8Array {
	const signature = signChange({ ed25519Seed: seed, ...fields })
	memo.verdicts.set(verdictKey(publicKey, signature, fields), true)
	return signature
}

export { replayMemo } from "./memo-replay"

/** A cause check against the log it names, keyed by the claim and the hash of every entry. */
export function causeMemo(memo: Memo, claim: CauseClaim, log: readonly LogEntry[]): boolean {
	const key = `${JSON.stringify(claim)}|${logKey(log)}`
	const known = memo.causes.get(key)
	if (known !== undefined) return known
	const verdict = checkCause(claim, log)
	memo.causes.set(key, verdict)
	return verdict
}
