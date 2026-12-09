import type { JsonObject } from "./jcs"
import type { Kind, Role } from "./log-rules"
import { compareUtf8 } from "./order"

/** A member's two public identity keys, as lowercase hex. */
export type PublicKeys = { readonly x25519: string; readonly ed25519: string }

export type Member = {
	readonly account_id: string
	readonly role: Role
	readonly public_keys: PublicKeys
	/** The author of the `add` or `key-change` that last set these keys; the owner at genesis (ADR 0004, decision 2). */
	readonly vouchedBy: string
	/**
	 * The first epoch this member is entitled to: 1 for genesis and for an `add` with history all, the
	 * epoch the `add` starts for an `add` with history from-now (ADR 0012, decision 1). A `key-change`
	 * re-seals epochs from here to the current one, and no earlier.
	 */
	readonly fromEpoch: number
}

export type Commitment = { readonly epoch: number; readonly key_commit: string }

/** The space's membership as a replay of its log leaves it (ADR 0004, decisions 2 and 3). */
export type LogState = {
	readonly space_id: string
	readonly owner: string
	readonly epoch: number
	readonly n: number
	readonly head: string
	readonly members: readonly Member[]
	readonly commitments: readonly Commitment[]
	/** The members who left since the last new epoch, which the next `rotate` re-signs for (ADR 0004). */
	readonly rotationPending: readonly string[]
}

/** Why a membership entry is rejected. The codes are stable and the shared vectors pin them. */
export type ReplayProblem =
	| "no-genesis"
	| "genesis-misplaced"
	| "bad-shape"
	| "wrong-space"
	| "bad-n"
	| "bad-prev-hash"
	| "bad-body"
	| "bad-signature"
	| "unknown-author"
	| "forbidden"
	| "bad-target"
	| "bad-epoch"
	| "bad-key-commit"
	| "bad-envelopes-hash"
	| "forked"

/** What an accepted entry does: the state after its effect, and whether it starts an epoch or needs envelopes. */
export type Plan = {
	readonly state: LogState
	readonly startsEpoch: boolean
	readonly envelopes: boolean
}

export type Outcome = Plan | ReplayProblem

/**
 * A membership entry as the per-kind rules read it, before its signature: its author, its kind and its
 * body. Every signed entry is one, so a replay and a draft check run the same rules (ADR 0010, decision 5).
 */
export type Draft = { readonly author: string; readonly kind: Kind; readonly body: JsonObject }

export type Planner = (state: LogState, draft: Draft, role: Role) => Outcome

export function memberOf(state: LogState, accountId: string): Member | undefined {
	return state.members.find((member) => member.account_id === accountId)
}

/** The state with its members replaced, kept in UTF-8 order of account id so output is stable. */
export function withMembers(state: LogState, members: readonly Member[]): LogState {
	const sorted = [...members].sort((a, b) => compareUtf8(a.account_id, b.account_id))
	return { ...state, members: sorted }
}

export function replaceMember(members: readonly Member[], next: Member): Member[] {
	return members.map((member) => (member.account_id === next.account_id ? next : member))
}

/** The state with one more member in `rotationPending`, kept in UTF-8 order. */
export function withLeft(state: LogState, accountId: string): LogState {
	return { ...state, rotationPending: [...state.rotationPending, accountId].sort(compareUtf8) }
}

/** The state with a member no longer in `rotationPending`: a member who left and is added again is not a leaver. */
export function withoutLeft(state: LogState, accountId: string): LogState {
	return { ...state, rotationPending: state.rotationPending.filter((id) => id !== accountId) }
}

/** True when the owner vouched for a member's keys, so the owner may make them an admin or an emergency contact, or hand them ownership (ADR 0004, decision 2). */
export function vouchedByOwner(state: LogState, member: Member): boolean {
	return member.vouchedBy === state.owner
}
