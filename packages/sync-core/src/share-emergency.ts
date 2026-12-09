import type { JsonObject, JsonValue } from "./jcs"
import type { Problem } from "./ledger-problem"
import { badField, field, isHex, keysProblems } from "./share-fields"
import { isShareName } from "./share-name"
import { isAccountId } from "./wire-fields"

/**
 * `sync.emergency`: a trusted contact and the spaces their emergency access covers (ADR 0012, decision 8).
 * The record's id is the contact's account id. `space_ids` is empty when `all_spaces` is true.
 */
export function emergencyProblems(id: string, values: JsonObject): Problem[] {
	const required = ["account_id", "name", "wait_days", "all_spaces", "space_ids"]
	const problems = keysProblems(values, required)
	if (!isAccountId(id) || values["account_id"] !== id) problems.push(badField("id"))
	field(values, "account_id", (value) => typeof value === "string" && isAccountId(value), problems)
	field(values, "name", isShareName, problems)
	field(values, "wait_days", isWaitDays, problems)
	field(values, "all_spaces", (value) => typeof value === "boolean", problems)
	const spaceIds = values["space_ids"]
	if (!(Array.isArray(spaceIds) && spaceIds.every(isSpaceId))) problems.push(badField("space_ids"))
	if (Array.isArray(spaceIds) && values["all_spaces"] === true && spaceIds.length > 0) {
		problems.push(badField("space_ids"))
	}
	return problems
}

/** `sync.kit`: a printed emergency kit, by its 16-byte id (ADR 0012, decision 8). */
export function kitProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["kit_id", "name", "created_at"])
	field(values, "kit_id", isSpaceId, problems)
	if (values["kit_id"] !== id) problems.push(badField("id"))
	field(values, "name", isShareName, problems)
	field(values, "created_at", isNonNegativeInteger, problems)
	return problems
}

/** A waiting period is an integer from 1 to 30 days (ADR 0012, decision 2). */
function isWaitDays(value: JsonValue): boolean {
	return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 30
}

/** A millisecond timestamp: an integer from zero up (ADR 0012, decision 8). */
function isNonNegativeInteger(value: JsonValue): boolean {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

/** A 16-byte space or kit id, as 32 lowercase hex characters. */
function isSpaceId(value: JsonValue): boolean {
	return isHex(value, 16)
}
