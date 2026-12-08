import {
	fromBase64url,
	fromHex,
	openEnvelope,
	type SignedKeyBundle,
	verifyKeyBundle,
} from "@trajectonomics/sync-core"
import { codeOf } from "./keys"
import type { BundleState, Working } from "./state"
import type { Verdict } from "./types"

/** An envelope opens its epoch's keys only against the commitment the log signed for that epoch. */
export async function envelopeStep(d: Working, epoch: number, text: unknown): Promise<Verdict[]> {
	const commitment = d.logState.commitments.find((item) => item.epoch === epoch)
	if (commitment === undefined) return [{ verdict: "refused", problem: "unknown-epoch" }]
	const sealed = typeof text === "string" ? fromBase64url(text) : undefined
	if (sealed === undefined) return [{ verdict: "refused", problem: "bad-encoding" }]
	try {
		const keys = await openEnvelope({
			recipientPrivateKey: d.x25519,
			recipientId: d.me,
			spaceId: fromHex(d.spaceId),
			epoch,
			envelope: sealed,
			expectedCommit: fromHex(commitment.key_commit),
		})
		d.keys.set(epoch, keys)
		return [{ verdict: "applied" }]
	} catch (error) {
		return [{ verdict: "refused", problem: codeOf(error) }]
	}
}

/** A key bundle is trusted when its signature verifies under the trusted key and its version does not go back. */
export function bundleStep(d: Working, signed: unknown): Verdict[] {
	const expected = d.bundle
	if (expected === undefined) return [{ verdict: "refused", problem: "no-trust-anchor" }]
	if (!verifies(signed, expected)) return [{ verdict: "refused", problem: "bad-bundle" }]
	d.bundle = { ...expected, lastSeenVersion: signed.version }
	return [{ verdict: "applied" }]
}

/** Whether a bundle verifies. Anything that is not an object, or that throws while being checked, does not. */
function verifies(signed: unknown, expected: BundleState): signed is SignedKeyBundle {
	if (typeof signed !== "object" || signed === null) return false
	try {
		return verifyKeyBundle(signed as SignedKeyBundle, {
			trustedSigningKey: expected.trustedSigningKey,
			accountId: expected.accountId,
			lastSeenVersion: expected.lastSeenVersion,
		})
	} catch {
		return false
	}
}
