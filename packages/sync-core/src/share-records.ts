import { toHex } from "./bytes"
import { inviteIdOf } from "./invite-binding"
import type { JsonObject, JsonValue } from "./jcs"
import { type Problem, type Validation, verdict } from "./ledger-problem"
import { emergencyProblems, kitProblems } from "./share-emergency"
import {
	badField,
	field,
	isBase64url,
	isHex,
	isPositiveInteger,
	keysProblems,
	secretBytesOf,
} from "./share-fields"
import { isShareName } from "./share-name"
import {
	MONTH_SUMMARY,
	monthProblems,
	PLAN_SUMMARY,
	planProblems,
	summariesOk,
} from "./share-summary"
import { isAccountId } from "./wire-fields"
import { INVITE_ROLES } from "./wire-invite-fields"

/** A check of one record: its id and its values, as the problems found. */
type Check = (id: string, values: JsonObject) => Problem[]

/** One check per sharing record type (ADR 0010, decision 6). A type not listed here is a problem. */
const CHECKS: Readonly<Record<string, Check>> = {
	"sync.space": spaceProblems,
	"sync.card": cardProblems,
	"sync.invite": inviteProblems,
	"sync.ledger": ledgerProblems,
	"sync.joined": joinedProblems,
	"sync.emergency": emergencyProblems,
	"sync.kit": kitProblems,
	[MONTH_SUMMARY]: monthProblems,
	[PLAN_SUMMARY]: planProblems,
}

/**
 * The verdict on one sharing record: its type, its id and its values, encrypted under its space's
 * key (ADR 0010, decision 6). An unknown type and values that are not an object are problems, never
 * a throw.
 */
export function validateShareRecord(type: string, id: string, values: JsonValue): Validation {
	const check = Object.hasOwn(CHECKS, type) ? CHECKS[type] : undefined
	if (check === undefined) return verdict([badField("type")])
	const object = objectOf(values)
	if (object === undefined) return verdict([{ code: "bad-field" }])
	return verdict(check(id, object))
}

/** `sync.space`: a name, and a kind that says whether the space holds summaries. */
function spaceProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["kind", "name"], ["summaries"])
	if (id !== "space") problems.push(badField("id"))
	field(values, "name", isShareName, problems)
	field(values, "kind", (value) => value === "household" || value === "summary", problems)
	return [...problems, ...summariesProblems(values)]
}

/** A summary space names its summaries, and a household has none. An unknown kind is `spaceProblems`'s. */
function summariesProblems(values: JsonObject): Problem[] {
	const kind = values["kind"]
	const present = Object.hasOwn(values, "summaries")
	const bad =
		kind === "summary"
			? !present || !summariesOk(values["summaries"])
			: kind === "household" && present
	return bad ? [badField("summaries")] : []
}

/** `sync.card`: a member's name, under the member's account id. */
function cardProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["name"])
	if (!isAccountId(id)) problems.push(badField("id"))
	field(values, "name", isShareName, problems)
	return problems
}

/** `sync.invite`: the invite's space, secret, role, history and expiry. Its id is the id of its secret. */
function inviteProblems(id: string, values: JsonObject): Problem[] {
	const required = ["space_id", "secret", "role", "history", "expires_at"]
	const problems = keysProblems(values, required)
	field(values, "space_id", isSpaceId, problems)
	field(values, "secret", (value) => secretBytesOf(value) !== undefined, problems)
	field(values, "role", (value) => INVITE_ROLES.some((role) => role === value), problems)
	field(values, "history", (value) => value === "all" || value === "from-now", problems)
	field(values, "expires_at", isPositiveInteger, problems)
	const secret = secretBytesOf(values["secret"])
	if (secret !== undefined && id !== toHex(inviteIdOf(secret))) problems.push(badField("id"))
	return problems
}

/** `sync.ledger`: the household space that holds this account's ledger (ADR 0010, decision 7). */
function ledgerProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["space_id", "genesis"])
	if (id !== "ledger") problems.push(badField("id"))
	field(values, "space_id", isSpaceId, problems)
	field(values, "genesis", (value) => isBase64url(value, 32), problems)
	return problems
}

/** The kinds a confirmed space can have: its own `sync.space` kind, or the emergency kind (ADR 0012, decision 2). */
const JOINED_KINDS = ["household", "summary", "emergency"]

/** `sync.joined`: a space this person confirmed, with what its log must show (ADR 0010, decision 6). */
function joinedProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["genesis", "inviter", "kind"])
	if (!isSpaceId(id)) problems.push(badField("id"))
	field(values, "genesis", (value) => isBase64url(value, 32), problems)
	field(values, "inviter", (value) => typeof value === "string" && isAccountId(value), problems)
	field(values, "kind", (value) => JOINED_KINDS.some((kind) => kind === value), problems)
	return problems
}

function isSpaceId(value: JsonValue): boolean {
	return isHex(value, 16)
}

function objectOf(value: JsonValue): JsonObject | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? value : undefined
}
