import {
	checkJoinRequest,
	fromBase64url,
	fromHex,
	openEnvelope,
	type SignedKeyBundle,
	SyncError,
	verifyKeyBundle,
} from "../../src/index"
import type { Device } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/**
 * A join request for an open invite: `checkJoinRequest` (ADR 0010, decision 3) checks its MAC and card against
 * the secret and the space. A secret that is not hex decodes to no bytes, so the check refuses it as
 * `bad-shape` instead of throwing.
 */
export function joinRequestStep(device: Device, secret: string, request: unknown): Verdict[] {
	const result = checkJoinRequest({
		secret: secretOf(secret),
		spaceId: device.start.spaceId,
		request,
	})
	return result.ok ? [{ verdict: "applied" }] : [{ verdict: "refused", problem: result.problem }]
}

function secretOf(secret: string): Uint8Array {
	try {
		return fromHex(secret)
	} catch {
		return new Uint8Array(0)
	}
}

/** An envelope: its epoch's keys open only against the commitment the log signed for that epoch. */
export async function envelope(device: Device, epoch: number, text: unknown): Promise<Verdict[]> {
	const commitment = device.logState.commitments.find((item) => item.epoch === epoch)
	if (commitment === undefined) return [{ verdict: "refused", problem: "unknown-epoch" }]
	const sealed = typeof text === "string" ? fromBase64url(text) : undefined
	if (sealed === undefined) return [{ verdict: "refused", problem: "bad-encoding" }]
	try {
		const keys = await openEnvelope({
			recipientPrivateKey: fromHex(device.start.x25519),
			recipientId: device.start.me,
			spaceId: fromHex(device.start.spaceId),
			epoch,
			envelope: sealed,
			expectedCommit: fromHex(commitment.key_commit),
		})
		device.keys.set(epoch, keys)
		return [{ verdict: "applied" }]
	} catch (error) {
		if (error instanceof SyncError) return [{ verdict: "refused", problem: error.code }]
		throw error
	}
}

/** A key bundle: the signature must verify under the trusted key, and the version may not go back. */
export function bundleStep(device: Device, signed: unknown): Verdict[] {
	const expected = device.bundle
	if (expected === undefined)
		throw new Error("the scenario has no bundle expectation to check against")
	if (!verifies(signed, expected)) return [{ verdict: "refused", problem: "bad-bundle" }]
	expected.lastSeenVersion = signed.version
	return [{ verdict: "applied" }]
}

type Expected = NonNullable<Device["bundle"]>

/** A malformed bundle does not verify: a non-object is refused, and a TypeError from one is too. */
function verifies(signed: unknown, expected: Expected): signed is SignedKeyBundle {
	if (typeof signed !== "object" || signed === null) return false
	try {
		return verifyKeyBundle(signed as SignedKeyBundle, {
			trustedSigningKey: expected.trustedSigningKey,
			accountId: expected.accountId,
			lastSeenVersion: expected.lastSeenVersion,
		})
	} catch (error) {
		if (error instanceof TypeError) return false
		throw error
	}
}
