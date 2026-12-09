import { hexOfLength } from "./log-entry"
import { fail, integerOf, isAccountId, isFailure, type Parsed } from "./wire-fields"

/** The roles an invite can grant. `emergency` is a trusted contact behind a waiting period (ADR 0005, ADR 0012, decision 1). */
export const INVITE_ROLES = ["admin", "writer", "reader", "emergency"] as const
export type InviteRole = (typeof INVITE_ROLES)[number]

/**
 * The invite limits (ADR 0010, decisions 3 and 4): a sealed card is at most 384 bytes, and a space
 * holds at most 20 open invites. They sit beside the invite messages, not in `WIRE_LIMITS`, which
 * predates them.
 */
export const INVITE_LIMITS: { readonly cardBytes: number; readonly invitesPerSpace: number } = {
	cardBytes: 384,
	invitesPerSpace: 20,
}

/** Lowercase hexadecimal of exactly `bytes` bytes, kept as its text. */
export function hexField(value: unknown, bytes: number, field: string): Parsed<string> {
	if (typeof value !== "string") return fail("bad-field", field)
	if (value.length !== bytes * 2) return fail("bad-length", field)
	return hexOfLength(value, bytes) === undefined ? fail("bad-encoding", field) : value
}

export function roleField(value: unknown): Parsed<InviteRole> {
	const known = (INVITE_ROLES as readonly unknown[]).includes(value)
	return known ? (value as InviteRole) : fail("bad-field", "role")
}

/** A positive safe integer: a time in milliseconds, which is never zero (ADR 0010, decision 6). */
export function positiveField(value: unknown, field: string): Parsed<number> {
	const number = integerOf(value, field)
	if (isFailure(number)) return number
	return number > 0 ? number : fail("bad-integer", field)
}

export function accountField(value: unknown, field: string): Parsed<string> {
	return isAccountId(value) ? value : fail("bad-field", field)
}
