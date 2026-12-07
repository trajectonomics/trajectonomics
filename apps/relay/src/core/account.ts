import {
	drawBytes,
	fromHex,
	type SignedKeyBundle,
	toHex,
	utf8,
	verifyKeyBundle,
} from "@trajectonomics/sync-core"
import { bundleShape, canonicalOf } from "./bundle-shape"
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

/** A signed bundle may hold at most 65,536 bytes of canonical JSON (relay ADR 0001, decision 12). */
const MAX_BUNDLE_BYTES = 65536

const HEX64 = /^[0-9a-f]{64}$/

/** `PUT /v1/me/keys`: a bundle signed for the caller, newer than the stored one or the same bytes (ADR 0002, decision 11). */
export function putKeys(body: unknown, deps: Deps): Outcome {
	const shaped = bundleShape(body)
	const canonical = shaped === undefined ? undefined : canonicalOf(shaped)
	if (shaped === undefined || canonical === undefined) return outcomeOf(rejected("bad-bundle"))
	if (utf8(canonical).length > MAX_BUNDLE_BYTES) return outcomeOf(refuse(413, "too-large"))
	if (!signedForCaller(shaped, deps.caller)) return outcomeOf(rejected("bad-bundle"))
	const account = deps.storage.account(deps.caller)
	const conflict = versionConflict(account.get()?.bundle ?? null, shaped, canonical)
	if (conflict !== undefined) return outcomeOf(conflict)
	account.putBundle(shaped, toHex(drawBytes(deps.random, 16)))
	return outcomeOf(reply(200, { version: shaped.version }))
}

/** A bundle the caller's own key signed, with a well-formed key and version. The key inside it is the one that must verify it. */
function signedForCaller(bundle: SignedKeyBundle, caller: string): boolean {
	const ed25519: unknown = bundle.publicKeys.ed25519
	if (typeof ed25519 !== "string" || !HEX64.test(ed25519)) return false
	if (!Number.isSafeInteger(bundle.version) || bundle.version < 1) return false
	return verified(bundle, caller)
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
	canonical: string,
): CoreResponse | undefined {
	if (stored === null || incoming.version > stored.version) return undefined
	const same = incoming.version === stored.version && canonicalOf(stored) === canonical
	return same ? undefined : refuse(409, "stale-version", { version: stored.version })
}
