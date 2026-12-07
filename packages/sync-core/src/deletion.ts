import { concat, expectLength, fromHex, toHex, utf8 } from "./bytes"
import { LOG_HEAD_BYTES } from "./change"
import { sign, verify } from "./ed25519"
import { LABELS } from "./labels"
import { hexOfLength, type LogEntry } from "./log-entry"
import { type ReplayOptions, replayLog } from "./log-replay"
import { type LogState, memberOf, type ReplayProblem } from "./log-state"
import { SPACE_ID_BYTES } from "./record"
import { ED25519_SIGNATURE_BYTES } from "./suite"

/** The owner's signed notice that deletes a space (ADR 0004, decision 10). Every field is lowercase hex, like a membership entry. */
export type DeletionNotice = {
	readonly space_id: string
	readonly log_head: string
	readonly signature: string
}

/** Why a deletion notice is refused. The codes are stable and the shared vectors pin them. */
export type DeletionProblem =
	| "bad-notice"
	| "wrong-space"
	| "log-invalid"
	| "stale-head"
	| "bad-signature"

/** The space's state when the notice holds, or why it does not. `replay` is set when the log itself fails. */
export type DeletionCheck =
	| { readonly ok: true; readonly state: LogState }
	| { readonly ok: false; readonly problem: DeletionProblem; readonly replay?: ReplayProblem }

/**
 * The bytes a deletion notice signature covers: the space delete label, the space id, then the log
 * head (ADR 0003's label table). A wrong length throws `invalid-input`.
 */
export function deletionMessage(input: {
	readonly spaceId: Uint8Array
	readonly logHead: Uint8Array
}): Uint8Array {
	expectLength("space id", input.spaceId, SPACE_ID_BYTES)
	expectLength("log head", input.logHead, LOG_HEAD_BYTES)
	return concat(utf8(LABELS.spaceDelete), input.spaceId, input.logHead)
}

/** Signs a deletion notice with the owner's Ed25519 identity seed. */
export function signDeletionNotice(input: {
	readonly spaceId: Uint8Array
	readonly logHead: Uint8Array
	readonly ed25519Seed: Uint8Array
}): DeletionNotice {
	const signature = sign({ seed: input.ed25519Seed, message: deletionMessage(input) })
	return {
		space_id: toHex(input.spaceId),
		log_head: toHex(input.logHead),
		signature: toHex(signature),
	}
}

/** Strict Ed25519 verification of a notice under a public key. Malformed input gives `false`, never a throw. */
export function verifyDeletionNotice(input: {
	readonly notice: DeletionNotice
	readonly publicKey: Uint8Array
}): boolean {
	const spaceId = hexOfLength(input.notice.space_id, SPACE_ID_BYTES)
	const logHead = hexOfLength(input.notice.log_head, LOG_HEAD_BYTES)
	const signature = hexOfLength(input.notice.signature, ED25519_SIGNATURE_BYTES)
	if (spaceId === undefined || logHead === undefined || signature === undefined) return false
	return verify({
		publicKey: input.publicKey,
		message: deletionMessage({ spaceId, logHead }),
		signature,
	})
}

/**
 * Checks a deletion notice against its space's log (ADR 0004, decision 10). The log must replay for
 * the space from the head the device remembers. The notice must name the log's last entry, and be
 * signed by the owner that log leaves at that head, so a notice over an earlier head, or from an
 * owner who has since transferred the space, is refused. Hostile input yields a problem, never a throw.
 */
export function checkDeletionNotice(
	notice: unknown,
	entries: readonly LogEntry[],
	options: ReplayOptions,
): DeletionCheck {
	if (!noticeShapeOk(notice)) return { ok: false, problem: "bad-notice" }
	if (notice.space_id !== options.spaceId) return { ok: false, problem: "wrong-space" }
	if (!Array.isArray(entries)) return { ok: false, problem: "log-invalid", replay: "bad-shape" }
	const replay = replayLog(entries, options)
	if (!replay.ok) return { ok: false, problem: "log-invalid", replay: replay.problem }
	const { state } = replay
	if (notice.log_head !== state.head) return { ok: false, problem: "stale-head" }
	const owner = memberOf(state, state.owner)
	const signed =
		owner !== undefined &&
		verifyDeletionNotice({ notice, publicKey: fromHex(owner.public_keys.ed25519) })
	return signed ? { ok: true, state } : { ok: false, problem: "bad-signature" }
}

/** A notice is an object with exactly its three fields, each lowercase hex of the right length. */
function noticeShapeOk(value: unknown): value is DeletionNotice {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	if (Object.keys(value).sort().join() !== "log_head,signature,space_id") return false
	const { space_id, log_head, signature } = value as Record<string, unknown>
	return (
		hexOfLength(space_id, SPACE_ID_BYTES) !== undefined &&
		hexOfLength(log_head, LOG_HEAD_BYTES) !== undefined &&
		hexOfLength(signature, ED25519_SIGNATURE_BYTES) !== undefined
	)
}
