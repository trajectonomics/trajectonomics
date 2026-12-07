import {
	canonicalize,
	drawBytes,
	fromHex,
	type JsonObject,
	type SignedKeyBundle,
	toHex,
	verifyKeyBundle,
} from "@trajectonomics/sync-core"
import {
	type CoreResponse,
	type Deps,
	type Outcome,
	outcomeOf,
	refuse,
	rejected,
	reply,
} from "./request"

/** `GET /v1/me`: the caller's generation, key bundle (held back after a restore), and spaces. */
export function accountMe(deps: Deps): Outcome {
	const account = deps.storage.account(deps.caller)
	const record = account.get()
	const held = record?.keys_held === true
	return outcomeOf(
		reply(200, {
			account_id: deps.caller,
			generation: record?.generation ?? null,
			keys: held ? null : (record?.bundle ?? null),
			keys_held: held,
			spaces: account.spaces(),
		}),
	)
}

/** A signed bundle may hold at most 65,536 characters of JSON (ADR 0002, decision 11). */
const MAX_BUNDLE_CHARS = 65536

const HEX64 = /^[0-9a-f]{64}$/

/** `PUT /v1/me/keys`: a bundle signed for the caller, newer than the stored one or the same bytes (ADR 0002, decision 11). */
export function putKeys(body: unknown, deps: Deps): Outcome {
	if ((JSON.stringify(body) ?? "").length > MAX_BUNDLE_CHARS) {
		return outcomeOf(refuse(413, "too-large"))
	}
	const bundle = bundleOf(body, deps.caller)
	if (bundle === undefined) return outcomeOf(rejected("bad-bundle"))
	const account = deps.storage.account(deps.caller)
	const conflict = versionConflict(account.get()?.bundle ?? null, bundle)
	if (conflict !== undefined) return outcomeOf(conflict)
	account.putBundle(bundle, toHex(drawBytes(deps.random, 16)))
	return outcomeOf(reply(200, { version: bundle.version }))
}

/** A bundle the caller's own key signed, or `undefined`. The key inside it is the one that must verify it. */
function bundleOf(body: unknown, caller: string): SignedKeyBundle | undefined {
	if (!isRecord(body) || !isRecord(body["publicKeys"])) return undefined
	const ed25519 = body["publicKeys"]["ed25519"]
	const version = body["version"]
	if (typeof ed25519 !== "string" || !HEX64.test(ed25519)) return undefined
	if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) return undefined
	const bundle = body as unknown as SignedKeyBundle
	return verified(bundle, caller) ? bundle : undefined
}

function verified(bundle: SignedKeyBundle, caller: string): boolean {
	try {
		return verifyKeyBundle(bundle, {
			trustedSigningKey: fromHex(bundle.publicKeys.ed25519),
			accountId: caller,
			lastSeenVersion: 1,
		})
	} catch {
		return false
	}
}

/** A bundle older than the stored one, or the stored version with other bytes, is refused with the stored version. */
function versionConflict(
	stored: SignedKeyBundle | null,
	incoming: SignedKeyBundle,
): CoreResponse | undefined {
	if (stored === null || incoming.version > stored.version) return undefined
	const same =
		incoming.version === stored.version &&
		canonicalize(stored as unknown as JsonObject) ===
			canonicalize(incoming as unknown as JsonObject)
	return same ? undefined : refuse(409, "stale-version", { version: stored.version })
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
