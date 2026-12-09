import { bytesToUtf8 } from "@noble/ciphers/utils.js"
import { equalBytes, utf8 } from "./bytes"
import { cardAad, cardKeyOf } from "./invite-binding"
import { canonicalize } from "./jcs"
import { isShareName } from "./share-name"
import { open } from "./suite"

/** The name a card holds, or `undefined` when it does not open or is not exactly the JCS of `{"name", "v": 1}` (ADR 0010, decision 3). */
export function nameInCard(
	secret: Uint8Array,
	binding: Uint8Array,
	sealed: Uint8Array,
): string | undefined {
	try {
		return nameOf(open({ key: cardKeyOf(secret), sealed, aad: cardAad(binding) }))
	} catch {
		return undefined
	}
}

/** The name of a decrypted card plaintext, refusing anything that is not the card's own JCS. */
function nameOf(plaintext: Uint8Array): string | undefined {
	const text = bytesToUtf8(plaintext)
	if (!equalBytes(utf8(text), plaintext)) return undefined
	const value = parseJson(text)
	if (!isCard(value) || !isShareName(value.name)) return undefined
	return canonicalize({ name: value.name, v: 1 }) === text ? value.name : undefined
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return undefined
	}
}

function isCard(value: unknown): value is { readonly name: string; readonly v: 1 } {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	const record = value as Record<string, unknown>
	return (
		Object.keys(record).sort().join() === "name,v" &&
		record["v"] === 1 &&
		typeof record["name"] === "string"
	)
}
