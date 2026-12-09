/** A `sync-phone` command that failed. `code` is the reply's fixed code, or `usage` for exit 2. */
export class PhoneError extends Error {
	readonly code: string

	constructor(code: string, message: string) {
		super(message)
		this.name = "PhoneError"
		this.code = code
	}
}

/** The sync status a phone replies with (`apps/openjot/docs/sync-adapter.md`): no record and no secret. */
export type SyncStatus = {
	readonly state: string
	readonly problem: string | null
	readonly reason: string | null
	readonly held: readonly { author: string; count: number; deleted: number }[]
	readonly waiting: number
	readonly quarantined: number
	readonly reviewFlags: number
	readonly lastRunAt: number | null
	readonly relayHost: string | null
	readonly notice: string | null
	readonly warnings: readonly string[]
	readonly applied: number
}

/** The engine's record input as the phone reads it: the `RecordInput` JSON of `apps/openjot/src-tauri/src/db.rs`. */
export type RecordInput = Readonly<Record<string, unknown>>

/** A refusal check's result: `ok` with the reply, or the exit code and the fixed code that refused. */
export type TryResult =
	| { readonly ok: true; readonly reply: Record<string, unknown> }
	| { readonly ok: false; readonly exit: number; readonly code: string; readonly stderr: string }
