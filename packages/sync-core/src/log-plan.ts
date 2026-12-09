import { fromHex } from "./bytes"
import { bodyKeys, bodyRole, bodyText } from "./log-body"
import { type LogEntry, verifyEntry } from "./log-entry"
import { planKeyChange, planLeave, planRemove, planRotate, planTransfer } from "./log-plan-more"
import { isAdministrator, type Kind, ownerOnly, type Role, takesRightAway } from "./log-rules"
import {
	type Draft,
	type LogState,
	type Member,
	memberOf,
	type Outcome,
	type Planner,
	replaceMember,
	vouchedByOwner,
	withMembers,
	withoutLeft,
} from "./log-state"

/** Genesis: the owner signs it with the key in its own body, and it starts epoch 1 (ADR 0004). */
export function planGenesis(entry: LogEntry): Outcome {
	const accountId = bodyText(entry.body, "account_id")
	const keys = bodyKeys(entry.body)
	if (entry.author !== accountId || !signedBy(entry, keys.ed25519)) return "bad-signature"
	const owner: Member = {
		account_id: accountId,
		role: "owner",
		public_keys: keys,
		vouchedBy: accountId,
		fromEpoch: 1,
	}
	const state: LogState = {
		space_id: entry.space_id,
		owner: accountId,
		epoch: 0,
		n: 0,
		head: "",
		members: [owner],
		commitments: [],
		rotationPending: [],
	}
	return { state, startsEpoch: true, envelopes: true }
}

/** Any later entry: it must be signed by its author's current key, and that author must be a member. */
export function planEntry(state: LogState, entry: LogEntry): Outcome {
	if (entry.kind === "genesis") return "genesis-misplaced"
	const signer = memberOf(state, entry.author)
	if (signer === undefined) return "unknown-author"
	if (!signedBy(entry, signer.public_keys.ed25519)) return "bad-signature"
	return PLANS[entry.kind](state, entry, signer.role)
}

/**
 * The per-kind rules of a draft, with no signature (ADR 0010, decision 5). The author's current role
 * decides, and a refusal has the code a replay gives the same entry. `planEntry` runs these rules
 * once the signature checks out, so a draft refused here is refused by a log too.
 */
export function planDraft(state: LogState, draft: Draft): Outcome {
	if (draft.kind === "genesis") return "genesis-misplaced"
	const role = memberOf(state, draft.author)?.role
	if (role === undefined) return "unknown-author"
	return PLANS[draft.kind](state, draft, role)
}

export function signedBy(entry: LogEntry, ed25519Hex: string): boolean {
	return verifyEntry({ entry, publicKey: fromHex(ed25519Hex) })
}

/** Add: an owner or admin adds a member; only the owner adds an admin or emergency member. */
function planAdd(state: LogState, entry: Draft, role: Role): Outcome {
	const granted = bodyRole(entry.body)
	if (!isAdministrator(role) || (ownerOnly(granted) && role !== "owner")) return "forbidden"
	const accountId = bodyText(entry.body, "account_id")
	if (memberOf(state, accountId) !== undefined) return "bad-target"
	const fromNow = entry.body["history"] === "from-now"
	const member: Member = {
		account_id: accountId,
		role: granted,
		public_keys: bodyKeys(entry.body),
		vouchedBy: entry.author,
		fromEpoch: fromNow ? state.epoch + 1 : 1,
	}
	return {
		state: withoutLeft(withMembers(state, [...state.members, member]), accountId),
		startsEpoch: entry.body["history"] === "from-now",
		envelopes: true,
	}
}

/** Set-role: an owner or admin changes a role; the owner's own role never changes here. */
function planSetRole(state: LogState, entry: Draft, role: Role): Outcome {
	const target = memberOf(state, bodyText(entry.body, "account_id"))
	if (target === undefined) return "bad-target"
	const granted = bodyRole(entry.body)
	if (!isAdministrator(role) || target.role === "owner") return "forbidden"
	if ((ownerOnly(target.role) || ownerOnly(granted)) && role !== "owner") return "forbidden"
	if (ownerOnly(granted) && !vouchedByOwner(state, target)) return "forbidden"
	const startsEpoch = takesRightAway(target.role, granted)
	const moved: Member = { ...target, role: granted }
	return {
		state: withMembers(state, replaceMember(state.members, moved)),
		startsEpoch,
		envelopes: startsEpoch,
	}
}

const PLANS: Record<Exclude<Kind, "genesis">, Planner> = {
	add: planAdd,
	"set-role": planSetRole,
	remove: planRemove,
	leave: planLeave,
	rotate: planRotate,
	"key-change": planKeyChange,
	transfer: planTransfer,
}
