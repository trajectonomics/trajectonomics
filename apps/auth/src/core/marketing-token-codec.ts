/** The base64url and HMAC primitives the unsubscribe token is built from. */
const encoder = new TextEncoder()

/** Base64url without padding, the form a URL carries unchanged. */
export function base64UrlEncode(bytes: Uint8Array): string {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** The bytes a base64url segment holds, or null when it is not base64url at all. */
export function base64UrlDecode(value: string): Uint8Array | null {
	if (!/^[A-Za-z0-9_-]*$/.test(value)) return null
	const padded = `${value.replace(/-/g, "+").replace(/_/g, "/")}${"=".repeat((4 - (value.length % 4)) % 4)}`
	try {
		const binary = atob(padded)
		const bytes = new Uint8Array(binary.length)
		for (let index = 0; index < binary.length; index += 1) {
			bytes[index] = binary.charCodeAt(index)
		}
		return bytes
	} catch {
		return null
	}
}

/** The HMAC-SHA256 of one text under one secret. */
export async function signatureOf(secret: string, text: string): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	)
	return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)))
}
