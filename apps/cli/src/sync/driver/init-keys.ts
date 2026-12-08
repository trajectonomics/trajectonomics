import { toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { createAccountKeys } from "../keys/account-keys"
import type { KeysFile } from "../keys/keys-file"
import { writeKeys } from "../keys/keys-io"
import { newPersonalSpace } from "../keys/space"
import type { RelayClient } from "../relay/client"
import { relayError } from "../relay/failure"
import { wireOf } from "./wire"

/** The arguments `init` and `join` share: the origin the device syncs with, its password and the ledger's handles. */
export type KeyInput = {
	readonly home: string
	readonly relay: RelayClient
	readonly random: (length: number) => Uint8Array
	readonly password: string
}

/**
 * A new account's keys and personal space, written to the keys file before anything is sent (ADR-0095 §2).
 * An account that already owns a space on the relay is not made again: `join` is the way onto it.
 */
export async function newKeys(
	input: KeyInput,
	origin: string,
	token: string | null,
): Promise<KeysFile | AppError> {
	const me = await input.relay.me()
	if (!me.ok) return relayError(me)
	if (me.body.spaces.some((space) => space.role === "owner")) {
		return fail("sync_already_set_up_elsewhere")
	}
	const accountId = me.body.account_id
	const account = await createAccountKeys({
		password: input.password,
		accountId,
		random: input.random,
	})
	if (isAppError(account)) return account
	const space = await newPersonalSpace({
		accountId,
		identity: account.identity,
		random: input.random,
	})
	const keys: KeysFile = {
		format: 1,
		relay: origin,
		token,
		accountId,
		spaceId: space.spaceId,
		deviceId: toHex(input.random(8)),
		ark: toHex(account.ark),
		x25519Private: toHex(account.identity.x25519Private),
		ed25519Seed: toHex(account.identity.ed25519Seed),
		bundle: account.bundle,
		genesis: space.genesis,
		genesisEnvelopes: space.envelopes.map((envelope) => wireOf(envelope)),
		pendingRecoveryKey: account.recoveryKey,
		keyStore: "file",
	}
	const failure = writeKeys(input.home, keys)
	return failure ?? keys
}
