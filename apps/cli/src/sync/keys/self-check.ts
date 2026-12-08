import {
	decodeRecoveryKey,
	equalBytes,
	type Identity,
	openIdentity,
	type SignedKeyBundle,
	SyncError,
	unwrapArkWithPassword,
	unwrapArkWithRecoveryKey,
} from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { selfCheckFailed } from "./key-errors"
import { bundleVerifies, FIRST_VERSION, wrapOf } from "./wraps"

/** What a new bundle is checked against: the bundle as it will be sent, and the values it was made from. */
export type NewBundleCheck = {
	readonly bundle: SignedKeyBundle
	readonly ark: Uint8Array
	readonly identity: Identity
	readonly password: string
	readonly accountId: string
	readonly recoveryKey: Uint8Array
	readonly recoveryText: string
}

/**
 * Opens the wraps and the identity of a new bundle, and checks each against the values it was made from
 * (root ADR 0008, decision 6). Undefined when all of them agree; `sync_self_check_failed` otherwise.
 */
export async function checkNewBundle(input: NewBundleCheck): Promise<AppError | undefined> {
	try {
		const passwordWrap = wrapOf(input.bundle, "password")
		const recoveryWrap = wrapOf(input.bundle, "recovery")
		if (passwordWrap === undefined || recoveryWrap === undefined) return selfCheckFailed()
		const viaPassword = await unwrapArkWithPassword({
			wrap: passwordWrap,
			password: input.password,
			accountId: input.accountId,
		})
		const viaRecovery = unwrapArkWithRecoveryKey({
			wrap: recoveryWrap,
			recoveryKey: input.recoveryKey,
		})
		const opened = openIdentity({
			ark: viaPassword,
			encryptedIdentity: input.bundle.encryptedIdentity,
		})
		const holds =
			equalBytes(viaPassword, input.ark) &&
			equalBytes(viaRecovery, input.ark) &&
			equalBytes(decodeRecoveryKey(input.recoveryText), input.recoveryKey) &&
			sameIdentity(opened, input.identity)
		const verifies = bundleVerifies(input.bundle, input.identity, input.accountId, FIRST_VERSION)
		return holds && verifies ? undefined : selfCheckFailed()
	} catch (error) {
		if (error instanceof SyncError) return selfCheckFailed()
		throw error
	}
}

function sameIdentity(left: Identity, right: Identity): boolean {
	return (
		equalBytes(left.x25519Private, right.x25519Private) &&
		equalBytes(left.ed25519Seed, right.ed25519Seed)
	)
}
