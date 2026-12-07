import { fromBase64url, toBase64url } from "../../src/base64url"
import { fromHex, toHex } from "../../src/index"

/** The text encodings a byte leaf can carry: lowercase hex in vectors, unpadded base64url on the wire. */
export type Encoding = "hex" | "b64u"

const LOWER_HEX = /^(?:[0-9a-f]{2})*$/

/** The bytes a string decodes to, or `undefined` unless it is exactly the canonical encoding. */
export function decodeStrict(text: string, encoding: Encoding): Uint8Array | undefined {
	if (encoding === "b64u") return fromBase64url(text)
	return LOWER_HEX.test(text) ? fromHex(text) : undefined
}

export function encodeAs(bytes: Uint8Array, encoding: Encoding): string {
	return encoding === "hex" ? toHex(bytes) : toBase64url(bytes)
}

/** True when the value is a string that decodes strictly to exactly `length` bytes. */
export function decodesTo(value: unknown, encoding: Encoding, length: number): boolean {
	if (typeof value !== "string") return false
	return decodeStrict(value, encoding)?.length === length
}
