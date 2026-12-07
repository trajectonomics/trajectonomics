/** The leaves of one membership log entry (ADR 0004, decision 2), under a prefix such as `entry` or `entries[*]`. */
export function entryLeaves(prefix: string): Record<string, string> {
	return {
		[`${prefix}.space_id`]: "hex16",
		[`${prefix}.prev_hash`]: "hex32",
		[`${prefix}.signature`]: "hex64",
		[`${prefix}.key_commit`]: "hex32",
		[`${prefix}.envelopes_hash`]: "hex32",
		[`${prefix}.n`]: "int",
		[`${prefix}.epoch`]: "int",
		[`${prefix}.author`]: "text",
		[`${prefix}.kind`]: "text",
	}
}

/** The leaves of a log entry that an older entry may omit (ADR 0004, decision 2). */
export function entryOptional(prefix: string): string[] {
	return [`${prefix}.key_commit`, `${prefix}.envelopes_hash`]
}

/** The optional leaves of a wire change: its cause is omitted when there is none. */
export const CHANGE_OPTIONAL = ["changes[*].cause"]

/** The leaves of one wire change in a push (ADR 0002, decision 5). */
export const CHANGE_LEAVES: Record<string, string> = {
	"changes[*].blind_id": "b64u16",
	"changes[*].log_head": "b64u32",
	"changes[*].signature": "b64u64",
	"changes[*].ciphertext": "b64u sealed",
	"changes[*].base_seq": "int",
	"changes[*].epoch": "int",
	"changes[*].cause": "cause",
}
