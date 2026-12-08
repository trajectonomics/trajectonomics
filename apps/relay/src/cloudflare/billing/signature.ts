/**
 * Standard Webhooks verification for Polar (`webhook-id`, `webhook-timestamp`, `webhook-signature`). The signed text is
 * `{id}.{timestamp}.{body}`, HMAC-SHA256 in base64, and a header may carry several `v1,` signatures.
 */

/** How far a timestamp may sit from now, either way, in seconds. */
const TOLERANCE_S = 300

export type WebhookHeaders = {
	readonly id: string | null
	readonly timestamp: string | null
	readonly signature: string | null
}

/** True when a signature verifies under either key form of the secret, and the timestamp is fresh. */
export async function verifyStandardWebhook(input: {
	readonly secret: string
	readonly headers: WebhookHeaders
	readonly body: string
	readonly now: number
}): Promise<boolean> {
	const { id, timestamp, signature } = input.headers
	if (id === null || timestamp === null || signature === null) return false
	if (!/^\d+$/.test(timestamp)) return false
	if (Math.abs(input.now / 1000 - Number(timestamp)) > TOLERANCE_S) return false
	const signed = new TextEncoder().encode(`${id}.${timestamp}.${input.body}`)
	const given = signature
		.split(" ")
		.filter((part) => part.startsWith("v1,"))
		.map((part) => decodeBase64(part.slice(3)))
		.filter((bytes): bytes is Uint8Array => bytes !== undefined)
	for (const keyBytes of keysOf(input.secret)) {
		const key = await crypto.subtle.importKey(
			"raw",
			keyBytes,
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["verify"],
		)
		for (const mac of given) {
			if (await crypto.subtle.verify("HMAC", key, mac, signed)) return true
		}
	}
	return false
}

/**
 * The two key forms: the whole `whsec_` string as UTF-8 (secrets made before 2026-09-08), and the base64 part decoded
 * the Standard Webhooks way. Either verifies.
 */
export function keysOf(secret: string): Uint8Array[] {
	const whole = new TextEncoder().encode(secret)
	const decoded = decodeBase64(secret.startsWith("whsec_") ? secret.slice(6) : secret)
	return decoded === undefined ? [whole] : [whole, decoded]
}

function decodeBase64(text: string): Uint8Array | undefined {
	try {
		return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
	} catch {
		return undefined
	}
}
