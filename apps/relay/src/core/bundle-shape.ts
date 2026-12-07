import { canonicalize, type JsonObject, type SignedKeyBundle } from "@trajectonomics/sync-core"

/** The fields a signed key bundle has, and the two a `publicKeys` has: exactly these, no more and no fewer (relay ADR 0001, decision 12). */
const BUNDLE_FIELDS = [
	"version",
	"suite",
	"accountId",
	"publicKeys",
	"encryptedIdentity",
	"wraps",
	"signature",
]
const PUBLIC_KEY_FIELDS = ["x25519", "ed25519"]

/** The bundle with exactly its seven fields, as the relay stores it, or `undefined`. Its values are not yet checked. */
export function bundleShape(body: unknown): SignedKeyBundle | undefined {
	if (!exactly(body, BUNDLE_FIELDS)) return undefined
	const keys = body["publicKeys"]
	if (!exactly(keys, PUBLIC_KEY_FIELDS)) return undefined
	return {
		version: body["version"],
		suite: body["suite"],
		accountId: body["accountId"],
		publicKeys: { x25519: keys["x25519"], ed25519: keys["ed25519"] },
		encryptedIdentity: body["encryptedIdentity"],
		wraps: body["wraps"],
		signature: body["signature"],
	} as SignedKeyBundle
}

/** The canonical JSON of a bundle, or `undefined` when a value has none: a float, a lone surrogate or a too-deep array. */
export function canonicalOf(bundle: SignedKeyBundle): string | undefined {
	try {
		return canonicalize(bundle as unknown as JsonObject)
	} catch {
		return undefined
	}
}

function exactly(value: unknown, names: readonly string[]): value is Record<string, unknown> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.keys(value).length === names.length &&
		names.every((name) => Object.hasOwn(value, name))
	)
}
