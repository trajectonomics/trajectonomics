import { fromHex, type Random, toHex } from "./bytes"
import { keyCommit } from "./envelope"
import type { JsonObject } from "./jcs"
import { bodyText } from "./log-body"
import { type Held, heldFor, type Sealed, sealAll } from "./log-author-seal"
import { checkDraft } from "./log-draft"
import { type LogEntry, signEntry, type UnsignedEntry } from "./log-entry"
import { type Envelope, envelopesHash } from "./log-envelopes"
import { applyEntry } from "./log-replay"
import type { Kind } from "./log-rules"
import type { EpochKeys } from "./log-seal"
import { type LogState, memberOf, type Plan, type ReplayProblem } from "./log-state"

/** Who writes an entry: the account id that signs it, and the Ed25519 seed of its identity key. */
export type Author = { readonly accountId: string; readonly signingSeed: Uint8Array }

export type AuthorInput = {
	readonly state: LogState
	readonly author: Author
	readonly kind: Kind
	readonly body: JsonObject
	/** The epochs' keys the author holds, by epoch number. */
	readonly epochKeys: ReadonlyMap<number, EpochKeys>
	readonly random: Random
}

/** A written entry, its envelopes, and the epoch it starts with its keys when it starts one. */
export type Authored =
	| {
			readonly ok: true
			readonly entry: LogEntry
			readonly envelopes: readonly Envelope[]
			readonly newEpoch?: { readonly epoch: number; readonly keys: EpochKeys }
	  }
	| { readonly ok: false; readonly problem: ReplayProblem | "missing-epoch-key" }

/**
 * Writes the next membership entry of `state` (ADR 0010, decision 5). The draft's rules run first, so a
 * refused draft draws no random bytes. Then the draws happen in a fixed order: the new space key (32
 * bytes) when the entry starts an epoch, then one 32-byte draw per envelope, the recipients in UTF-8
 * order of account id and each one's epochs ascending. Only an entry that seals (one that starts an
 * epoch, or an `add` with history all) needs epoch keys, so a member can `leave` before its device has
 * the newest envelope. Then the signature. Before it returns, the entry
 * runs through `applyEntry` on `state`, so an entry the log would refuse is refused here with the log's
 * own code. A `key-change` seals the target's epochs to its new X25519 key (ADR 0012, decision 5).
 */
export async function authorEntry(input: AuthorInput): Promise<Authored> {
	const { state, author, kind, body } = input
	const draft = checkDraft(state, { author: author.accountId, kind, body })
	if (!draft.ok) return { ok: false, problem: draft.problem }
	const addsAll = kind === "add" && body["history"] === "all"
	const rotates = kind === "key-change"
	const epoch = draft.plan.startsEpoch ? state.epoch + 1 : state.epoch
	let sealed: Sealed = { envelopes: [] }
	if (draft.plan.startsEpoch || addsAll || rotates) {
		const held = rotates
			? keyChangeHeld(input.epochKeys, state, bodyText(body, "account_id"))
			: heldFor(input.epochKeys, state, addsAll)
		if (held === undefined) return { ok: false, problem: "missing-epoch-key" }
		sealed = await sealAll({
			random: input.random,
			state,
			plan: draft.plan,
			kind,
			body,
			held,
			epoch,
		})
	}
	const unsigned = unsignedFor({ state, author, kind, body, epoch, plan: draft.plan, ...sealed })
	const entry = signEntry({ entry: unsigned, ed25519Seed: author.signingSeed })
	const check = applyEntry(state, entry, state.space_id)
	if (!check.ok) return { ok: false, problem: check.problem }
	const newEpoch = sealed.newEpoch
	return {
		ok: true,
		entry,
		envelopes: sealed.envelopes,
		...(newEpoch === undefined ? {} : { newEpoch }),
	}
}

/** The unsigned entry: its chain position, its author and body, and the commitment and hash its envelopes need. */
function unsignedFor(input: {
	readonly state: LogState
	readonly author: Author
	readonly kind: Kind
	readonly body: JsonObject
	readonly epoch: number
	readonly plan: Plan
	readonly envelopes: readonly Envelope[]
	readonly newEpoch?: { readonly epoch: number; readonly keys: EpochKeys }
}): UnsignedEntry {
	const { newEpoch } = input
	const commit =
		newEpoch === undefined
			? undefined
			: keyCommit({ spaceId: fromHex(input.state.space_id), epoch: input.epoch, ...newEpoch.keys })
	return {
		space_id: input.state.space_id,
		n: input.state.n + 1,
		prev_hash: input.state.head,
		author: input.author.accountId,
		kind: input.kind,
		body: input.body,
		epoch: input.epoch,
		...(commit === undefined ? {} : { key_commit: toHex(commit) }),
		...(input.plan.envelopes ? { envelopes_hash: toHex(envelopesHash(input.envelopes)) } : {}),
	}
}

/**
 * The epochs a `key-change` re-seals (ADR 0012, decision 5): from the target's `fromEpoch` to the current
 * epoch, the ones the author holds, in ascending order. The current epoch's keys must be held, so an
 * author without them is refused; an earlier epoch the author lacks is skipped, not refused. The
 * returned `past` holds the epochs before the current one, and `current` the current epoch's keys.
 */
function keyChangeHeld(
	epochKeys: ReadonlyMap<number, EpochKeys>,
	state: LogState,
	target: string,
): Held | undefined {
	const member = memberOf(state, target)
	const current = epochKeys.get(state.epoch)
	if (member === undefined || current === undefined) return undefined
	const past: Array<readonly [number, EpochKeys]> = []
	for (let epoch = member.fromEpoch; epoch < state.epoch; epoch++) {
		const keys = epochKeys.get(epoch)
		if (keys !== undefined) past.push([epoch, keys])
	}
	return { current, past }
}
