import type { JsonObject } from "./jcs"
import { hexOfLength } from "./log-entry"
import { type Kind, ROLES, type Role } from "./log-rules"
import type { PublicKeys } from "./log-state"

/** The fields each kind's body holds, and nothing else (ADR 0004, decision 2). */
const BODY_KEYS: Record<Kind, readonly string[]> = {
	genesis: ["account_id", "public_keys"],
	add: ["account_id", "history", "public_keys", "role"],
	"set-role": ["account_id", "role"],
	remove: ["account_id"],
	leave: [],
	rotate: [],
	"key-change": ["account_id", "public_keys"],
	transfer: ["account_id"],
}

const CHECKS: Record<string, (value: unknown) => boolean> = {
	account_id: (value) => typeof value === "string" && value.length > 0,
	history: (value) => value === "all" || value === "from-now",
	public_keys: isPublicKeys,
	role: (value) => (ROLES as readonly unknown[]).includes(value) && value !== "owner",
}

/** True when a body holds exactly the fields its kind names, each well formed. The owner is never granted by `role`. */
export function bodyIsValid(kind: Kind, body: JsonObject): boolean {
	const keys = BODY_KEYS[kind]
	return hasExactKeys(body, keys) && keys.every((key) => CHECKS[key]?.(body[key]) === true)
}

export function hasExactKeys(value: object, keys: readonly string[]): boolean {
	const present = Object.keys(value).sort()
	const expected = [...keys].sort()
	return present.length === expected.length && expected.every((key, i) => present[i] === key)
}

export const bodyText = (body: JsonObject, key: string): string => body[key] as string

export const bodyKeys = (body: JsonObject): PublicKeys => body["public_keys"] as PublicKeys

export const bodyRole = (body: JsonObject): Role => body["role"] as Role

function isPublicKeys(value: unknown): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	const keys = value as Record<string, unknown>
	return (
		hasExactKeys(keys, ["ed25519", "x25519"]) &&
		hexOfLength(keys["ed25519"], 32) !== undefined &&
		hexOfLength(keys["x25519"], 32) !== undefined
	)
}
