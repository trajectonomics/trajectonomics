import { fromBase64url, toBase64url } from "@trajectonomics/sync-core"

/** Binary fields travel as unpadded base64url (ADR 0002, decision 5). */
export const b64 = (bytes: Uint8Array): string => toBase64url(bytes)

export function unb64(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined) throw new Error("a wire field is not canonical base64url")
	return bytes
}

/** The JSON text a message travels as, so no object is shared between a device and the relay. */
export const encodeWire = (value: unknown): string => JSON.stringify(value)
export const decodeWire = (text: string): unknown => JSON.parse(text)

const HEX: readonly string[] = Array.from({ length: 256 }, (_, byte) =>
	byte.toString(16).padStart(2, "0"),
)

/** Lowercase hex of bytes, through a table: the keys of the memos and the device's heads are built this way. */
export function hexOf(bytes: Uint8Array): string {
	let text = ""
	for (const byte of bytes) text += HEX[byte]
	return text
}
