import type { RecordState } from "@trajectonomics/sync-core"
import type { RecordKey, Verdict } from "./types"

/** A change as `POST /v1/spaces/{id}/push` takes it: binary fields in unpadded base64url. */
export type WireChange = {
	readonly blind_id: string
	readonly base_seq: number
	readonly epoch: number
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
}

/** What one step produced: verdicts, the records it changed, and whatever the caller must send or show. */
export type Output = {
	readonly verdicts: readonly Verdict[]
	readonly changed: readonly RecordState[]
	readonly push?: { readonly changes: readonly WireChange[]; readonly keys: readonly RecordKey[] }
	readonly review?: readonly (RecordKey & { readonly problem: "too-large" })[]
	readonly comparison?: { readonly agree: number; readonly disagree: readonly string[] }
	readonly problem?: string
}
