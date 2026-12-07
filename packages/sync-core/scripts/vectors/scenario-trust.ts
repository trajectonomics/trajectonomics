import {
	fromBase64url,
	fromHex,
	openEnvelope,
	type SignedKeyBundle,
	SyncError,
	verifyKeyBundle,
} from "../../src/index"
import type { Device } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/** An envelope: its epoch's keys open only against the commitment the log signed for that epoch. */
export async function envelope(device: Device, epoch: number, text: string): Promise<Verdict[]> {
	const commitment = device.logState.commitments.find((item) => item.epoch === epoch)
	if (commitment === undefined) return [{ verdict: "refused", problem: "unknown-epoch" }]
	const sealed = fromBase64url(text)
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
export function bundleStep(device: Device, signed: SignedKeyBundle): Verdict[] {
	const expected = device.bundle
	if (expected === undefined)
		throw new Error("the scenario has no bundle expectation to check against")
	const ok = verifyKeyBundle(signed, {
		trustedSigningKey: expected.trustedSigningKey,
		accountId: expected.accountId,
		lastSeenVersion: expected.lastSeenVersion,
	})
	if (!ok) return [{ verdict: "refused", problem: "bad-bundle" }]
	expected.lastSeenVersion = signed.version
	return [{ verdict: "applied" }]
}
