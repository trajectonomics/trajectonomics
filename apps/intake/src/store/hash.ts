import { toHex } from "../core/receipt"

/** Lowercase hex SHA-256 of the text's UTF-8 bytes; the secret is the only input hashed. */
export async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
	return toHex(new Uint8Array(digest))
}
