/**
 * The strict wire format of `POST /internal/emergency-email` (ADR 0012, decision 7). Pure: the body
 * arrives as a parsed JSON value and the answer is a typed result, so the handler and the tests
 * share one rule. Unknown fields are refused, so a field the relay adds later cannot slip through.
 */
import {
	isId,
	isKitName,
	isRecord,
	isTimestamp,
	isWaitDays,
	onlyFields,
} from "./emergency-email-fields"

export type EmergencyRequestEmail = {
	readonly kind: "emergency-request"
	readonly ownerId: string
	readonly requesterId: string
	readonly waitDays: number
	readonly releaseAt: number
}

export type KitUsedEmail = {
	readonly kind: "kit-used"
	readonly ownerId: string
	readonly holderId: string
	readonly kitName: string
	readonly usedAt: number
}

export type EmergencyEmailRequest = EmergencyRequestEmail | KitUsedEmail

/** The one rule a body failed, so the endpoint can say which field to fix. */
export type EmergencyEmailParseError =
	| "invalid_body"
	| "unknown_kind"
	| "unknown_field"
	| "invalid_owner_id"
	| "invalid_requester_id"
	| "invalid_wait_days"
	| "invalid_release_at"
	| "invalid_holder_id"
	| "invalid_kit_name"
	| "invalid_used_at"

export type EmergencyEmailParse =
	| { readonly ok: true; readonly request: EmergencyEmailRequest }
	| { readonly ok: false; readonly error: EmergencyEmailParseError }

const REQUEST_FIELDS: readonly string[] = [
	"kind",
	"owner_id",
	"requester_id",
	"wait_days",
	"release_at",
]
const KIT_FIELDS: readonly string[] = ["kind", "owner_id", "holder_id", "kit_name", "used_at"]

function fail(error: EmergencyEmailParseError): EmergencyEmailParse {
	return { ok: false, error }
}

function parseRequest(record: Record<string, unknown>): EmergencyEmailParse {
	if (!onlyFields(record, REQUEST_FIELDS)) return fail("unknown_field")
	const ownerId = record["owner_id"]
	if (!isId(ownerId)) return fail("invalid_owner_id")
	const requesterId = record["requester_id"]
	if (!isId(requesterId)) return fail("invalid_requester_id")
	const waitDays = record["wait_days"]
	if (!isWaitDays(waitDays)) return fail("invalid_wait_days")
	const releaseAt = record["release_at"]
	if (!isTimestamp(releaseAt)) return fail("invalid_release_at")
	return {
		ok: true,
		request: { kind: "emergency-request", ownerId, requesterId, waitDays, releaseAt },
	}
}

function parseKitUsed(record: Record<string, unknown>): EmergencyEmailParse {
	if (!onlyFields(record, KIT_FIELDS)) return fail("unknown_field")
	const ownerId = record["owner_id"]
	if (!isId(ownerId)) return fail("invalid_owner_id")
	const holderId = record["holder_id"]
	if (!isId(holderId)) return fail("invalid_holder_id")
	const kitName = record["kit_name"]
	if (!isKitName(kitName)) return fail("invalid_kit_name")
	const usedAt = record["used_at"]
	if (!isTimestamp(usedAt)) return fail("invalid_used_at")
	return { ok: true, request: { kind: "kit-used", ownerId, holderId, kitName, usedAt } }
}

/** Parses a JSON body into one of the two emergency emails, or names the field that failed. */
export function parseEmergencyEmailRequest(value: unknown): EmergencyEmailParse {
	if (!isRecord(value)) return fail("invalid_body")
	switch (value["kind"]) {
		case "emergency-request":
			return parseRequest(value)
		case "kit-used":
			return parseKitUsed(value)
		default:
			return fail("unknown_kind")
	}
}
