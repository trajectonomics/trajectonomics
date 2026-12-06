import { base64url } from "./web-auth"

export { base64url }

/** The fixed Google OAuth2 token endpoint; never read from the service-account JSON. */
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"

/** The read-only Cloud Storage scope for Play Console statistics reports. */
export const PLAY_STORAGE_SCOPE = "https://www.googleapis.com/auth/devstorage.read_only"

const JWT_TTL_SECONDS = 600
const BEGIN_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----"
const END_PRIVATE_KEY = "-----END PRIVATE KEY-----"

/** The three fields a Google service-account JSON key needs to mint a JWT assertion. */
export type ServiceAccountKey = {
	clientEmail: string
	privateKeyPem: string
	privateKeyId: string
}

/** Raised when a service-account JSON key or PEM is malformed; never carries key material. */
export class GoogleJwtError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "GoogleJwtError"
	}
}

function requiredString(record: Record<string, unknown>, field: string): string {
	const value = record[field]
	if (typeof value !== "string" || value.length === 0) {
		throw new GoogleJwtError(`service account key missing ${field}`)
	}
	return value
}

/** Parses a Google service-account JSON key without leaking its text into any error message. */
export function serviceAccountKey(json: string): ServiceAccountKey {
	let parsed: unknown
	try {
		parsed = JSON.parse(json)
	} catch {
		throw new GoogleJwtError("invalid service account key JSON")
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new GoogleJwtError("invalid service account key")
	}
	const record = parsed as Record<string, unknown>
	return {
		clientEmail: requiredString(record, "client_email"),
		privateKeyPem: requiredString(record, "private_key"),
		privateKeyId: requiredString(record, "private_key_id"),
	}
}

/** Builds the unpadded base64url `header.claims` signing input for an RS256 Google JWT assertion. */
export function jwtSigningInput(key: ServiceAccountKey, nowSec: number): string {
	const encoder = new TextEncoder()
	const header = base64url(
		encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid: key.privateKeyId })),
	)
	const claims = base64url(
		encoder.encode(
			JSON.stringify({
				iss: key.clientEmail,
				scope: PLAY_STORAGE_SCOPE,
				aud: GOOGLE_TOKEN_URL,
				iat: nowSec,
				exp: nowSec + JWT_TTL_SECONDS,
			}),
		),
	)
	return `${header}.${claims}`
}

/** Decodes a PKCS#8 PEM private key into DER bytes for WebCrypto `importKey("pkcs8", ...)`. */
export function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
	const start = pem.indexOf(BEGIN_PRIVATE_KEY)
	const end = pem.indexOf(END_PRIVATE_KEY)
	if (start === -1 || end === -1 || end <= start) {
		throw new GoogleJwtError("invalid PEM private key")
	}
	const body = pem.slice(start + BEGIN_PRIVATE_KEY.length, end).replace(/\s+/g, "")
	if (body.length === 0) throw new GoogleJwtError("empty PEM private key")
	let binary: string
	try {
		binary = atob(body)
	} catch {
		throw new GoogleJwtError("invalid base64 in PEM private key")
	}
	const bytes = new Uint8Array(new ArrayBuffer(binary.length))
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index)
	}
	return bytes
}
