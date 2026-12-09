/**
 * The log entries and account ids the Sync panel's tests share, shaped as the relay stores them. The
 * fields the replay does not read carry real shapes, so a test reads like a relay's log.
 */

export const SPACE = "a".repeat(32)
export const OTHER_SPACE = "b".repeat(32)
export const OWNER = "owner-01"
export const ADMIN = "admin-01"
export const WRITER_A = "writer-a"
export const WRITER_B = "writer-b"
export const READER = "reader-01"
export const EMERGENCY = "emergency-01"
export const KEYS = { ed25519: "11".repeat(32), x25519: "22".repeat(32) }

/** A log entry as the relay stores it, with a zero prev_hash and signature. */
export function entry(
	n: number,
	kind: string,
	author: string,
	body: Record<string, unknown>,
	spaceId = SPACE,
): unknown {
	return {
		space_id: spaceId,
		n,
		prev_hash: "00".repeat(32),
		author,
		kind,
		body,
		epoch: 0,
		signature: "00".repeat(64),
	}
}

export const genesis = (): unknown =>
	entry(0, "genesis", OWNER, { account_id: OWNER, public_keys: KEYS })

/** An `add` of `account` in `role`, made by `author` (the owner unless a test says otherwise). */
export function add(n: number, account: string, role: string, author = OWNER): unknown {
	return entry(n, "add", author, { account_id: account, history: "all", public_keys: KEYS, role })
}
