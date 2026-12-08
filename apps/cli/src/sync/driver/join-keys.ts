import { type LogEntry, type SignedKeyBundle, toHex } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import type { KeysFile } from "../keys/keys-file"
import type { UnlockedKeys } from "../keys/unlock"
import { unlockWithPassword, unlockWithRecovery } from "../keys/unlock"
import type { LogEnvelope } from "../relay/log-calls"
import { wireOf } from "./wire"

/** How a joining device proves it may open the account: its sync password, or the recovery key written down at init. */
export type JoinSecret = { readonly password: string } | { readonly recoveryKey: string }

/** The keys this device opens the account's bundle with (ADR-0095 §2, trust on join). */
export async function unlockOf(
	secret: JoinSecret,
	bundle: SignedKeyBundle,
	accountId: string,
): Promise<UnlockedKeys | AppError> {
	if ("password" in secret) {
		return unlockWithPassword(bundle, secret.password, accountId, bundle.version)
	}
	return unlockWithRecovery(bundle, secret.recoveryKey, accountId, bundle.version)
}

/** The keys file of a joined device: the bundle it verified, its genesis and the envelopes of the genesis entry. */
export function joinedKeysOf(args: {
	readonly origin: string
	readonly token: string | null
	readonly accountId: string
	readonly spaceId: string
	readonly deviceId: string
	readonly unlocked: UnlockedKeys
	readonly bundle: SignedKeyBundle
	readonly entries: readonly LogEntry[]
	readonly envelopes: readonly LogEnvelope[]
}): KeysFile {
	const [genesis] = args.entries
	if (genesis === undefined) throw new Error("joinedKeysOf: the log has no genesis")
	return {
		format: 1,
		relay: args.origin,
		token: args.token,
		accountId: args.accountId,
		spaceId: args.spaceId,
		deviceId: args.deviceId,
		ark: toHex(args.unlocked.ark),
		x25519Private: toHex(args.unlocked.identity.x25519Private),
		ed25519Seed: toHex(args.unlocked.identity.ed25519Seed),
		bundle: args.bundle,
		genesis,
		genesisEnvelopes: args.envelopes.filter((envelope) => envelope.n === 0).map(wireOf),
		pendingRecoveryKey: null,
		keyStore: "file",
	}
}
