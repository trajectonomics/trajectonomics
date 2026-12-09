import type {
	Clock,
	DeletionNotice,
	JsonValue,
	LogEntry,
	RecordState,
} from "@trajectonomics/sync-core"
import type { Candidate, KeyHex, QuarantinedChange, RecordKey, RecordOrigin } from "./types"

/** What a device starts from. `signer` and `deviceId` are optional, so a reader-only start needs neither. */
export type EngineStart = {
	readonly me: string
	readonly x25519: string
	readonly spaceId: string
	readonly log: readonly LogEntry[]
	readonly keys: readonly KeyHex[]
	readonly records: readonly RecordState[]
	readonly highestSeq: number
	readonly clock: Clock
	readonly firstPull: boolean
	readonly deleted?: boolean
	readonly bundle: {
		readonly accountId: string
		readonly trustedSigningKey: string
		readonly lastSeenVersion: number
	} | null
	readonly signer?: { readonly accountId: string; readonly ed25519Seed: string }
	readonly deviceId?: string
	readonly generation?: string | null
	readonly relaySeqs?: Readonly<Record<string, number>>
	readonly dirty?: readonly RecordKey[]
	readonly held?: readonly Candidate[]
	/** The origin of each record's last applied change, as a start's snapshot holds it. Absent means none. */
	readonly origins?: Readonly<Record<string, RecordOrigin>>
	readonly quarantined?: readonly QuarantinedChange[]
	readonly lastAppliedSeq?: number
	readonly cleanSincePush?: boolean
}

/** The relay's and the person's inputs, in the shape a scenario step has, and the CLI's own. */
export type Input =
	| { readonly relay: "pull"; readonly response: unknown }
	| { readonly relay: "log"; readonly entries: unknown }
	| { readonly relay: "deletion"; readonly notice: DeletionNotice }
	| { readonly relay: "envelope"; readonly epoch: number; readonly envelope: unknown }
	| { readonly relay: "bundle"; readonly bundle: unknown }
	| { readonly relay: "unavailable" | "space-deleted" }
	| {
			readonly client: "edit"
			readonly type: string
			readonly id: string
			readonly field: string
			readonly value: JsonValue
			readonly atMs?: number
	  }
	| { readonly client: "prepare-push" | "recheck" | "approve" | "compare" }
	| { readonly relay: "push-accepted"; readonly seqs: readonly number[] }
	| { readonly relay: "push-stale"; readonly stale: readonly string[] }
	| { readonly relay: "generation"; readonly generation: string | null }
