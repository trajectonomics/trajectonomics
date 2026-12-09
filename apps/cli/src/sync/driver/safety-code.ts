import { fromHex, type Identity, safetyCode } from "@trajectonomics/sync-core"
import type { KeysFile } from "../keys/keys-file"
import { identityOf } from "./shared"

/** A safety code's digits, without its spaces or dashes, for comparison (ADR 0004, decision 5). */
export function digitsOf(text: string): string {
	return text.replace(/\D/g, "")
}

/** Whether a code the person typed names the same account as the safety code a device computed. */
export function codeMatches(typed: string, expected: string): boolean {
	const digits = digitsOf(typed)
	return digits !== "" && digits === digitsOf(expected)
}

/** The safety code of this device's own identity, which it reads out to an inviter (ADR 0004, decision 5). */
export function ownSafetyCode(keys: KeysFile): string {
	return codeOf(identityOf(keys))
}

/** The safety code of a member's public keys, as the log names them in lowercase hex. */
export function codeOfKeys(keys: { readonly x25519: string; readonly ed25519: string }): string {
	return safetyCode({ x25519: fromHex(keys.x25519), ed25519: fromHex(keys.ed25519) })
}

function codeOf(identity: Identity): string {
	return safetyCode({ x25519: identity.x25519Public, ed25519: identity.ed25519Public })
}
