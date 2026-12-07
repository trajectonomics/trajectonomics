import type { LogEntry } from "./log-entry"
import type { Role } from "./log-rules"
import { compareUtf8 } from "./order"

/** A member's two public identity keys, as lowercase hex. */
export type PublicKeys = { readonly x25519: string; readonly ed25519: string }

export type Member = {
	readonly account_id: string
	readonly role: Role
	readonly public_keys: PublicKeys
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

export type Planner = (state: LogState, entry: LogEntry, role: Role) => Outcome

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
