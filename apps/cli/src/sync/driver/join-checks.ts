import type { Database } from "bun:sqlite"
import {
	type JsonObject,
	type JsonValue,
	type LogEntry,
	replayLog,
	type SignedKeyBundle,
} from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { publicKeysOf } from "../keys/account-keys"
import type { KeysFile } from "../keys/keys-file"
import type { UnlockedKeys } from "../keys/unlock"
import type { RelayClient } from "../relay/client"
import { relayError } from "../relay/failure"
import { syncEnabled } from "../store/tables"
import { ledgerIsEmpty } from "../store/tables-queue"
import { refusedByRelay } from "./fail"
import { readWholeLog, type WholeLog } from "./log-read"

/** The account the relay holds for the caller, and its personal space. */
export type Account = {
	readonly accountId: string
	readonly spaceId: string
	readonly bundle: SignedKeyBundle
}

/** What a join refuses before it asks the relay: a device already set up, or a ledger that already has rows. */
export function joinRefusal(db: Database, existing: KeysFile | null): AppError | undefined {
	const enabled = syncEnabled(db)
	if (existing !== null && enabled) return fail("sync_already_set_up")
	if (existing === null && enabled) return fail("sync_keys_missing")
	if (!ledgerIsEmpty(db)) return fail("sync_join_needs_empty_ledger")
	return undefined
}

/** The account the relay holds for the caller. A relay still restoring its keys has none to give, so the join waits. */
export async function accountOf(relay: RelayClient): Promise<Account | AppError> {
	const me = await relay.me()
	if (!me.ok) return relayError(me)
	if (me.body.keys_held) return fail("sync_relay_restoring")
	const bundle = me.body.keys
	const owner = me.body.spaces.find((space) => space.role === "owner")
	if (bundle === null || owner === undefined) {
		return fail("sync_no_account", {
			hint: `Run \`${PROGRAM_NAME} sync init\` on the first device.`,
		})
	}
	return { accountId: me.body.account_id, spaceId: owner.space_id, bundle }
}

/** The owner space's whole membership log, which must replay from its genesis (ADR-0095 §2). */
export async function wholeLogOf(
	relay: RelayClient,
	spaceId: string,
): Promise<WholeLog | AppError> {
	const whole = await readWholeLog(relay, spaceId)
	if (isAppError(whole)) return whole
	if (!replayLog(whole.entries, { spaceId }).ok) {
		return refusedByRelay("The sync relay's membership log does not replay.")
	}
	return whole
}

/** A device already set up for another account or space cannot join this one. */
export function setUpElsewhere(existing: KeysFile | null, account: Account): boolean {
	return (
		existing !== null &&
		(existing.accountId !== account.accountId || existing.spaceId !== account.spaceId)
	)
}

/** The space a join checks a log against: this account, the space the relay names for it, and its identity's Ed25519 key. */
export type Founder = {
	readonly accountId: string
	readonly spaceId: string
	readonly ed25519: string
}

/**
 * Whether `entry` is the genesis of the space `founder` founded (ADR-0095 §2, trust on join): the entry that starts
 * the space, authored by the account and naming it, and holding the Ed25519 key of the account's identity. Replay
 * does not establish this, because a relay can found a space of its own and sign its genesis with a key its body names.
 */
export function isFoundedBy(entry: LogEntry | undefined, founder: Founder): boolean {
	if (entry === undefined || entry.kind !== "genesis") return false
	return (
		entry.space_id === founder.spaceId &&
		entry.author === founder.accountId &&
		entry.body["account_id"] === founder.accountId &&
		ed25519Named(entry.body) === founder.ed25519
	)
}

/** The Ed25519 key a genesis body's `public_keys` names (the field path the log's body rules use), if it names one. */
function ed25519Named(body: JsonObject): JsonValue | undefined {
	const keys = body["public_keys"]
	if (typeof keys !== "object" || keys === null || Array.isArray(keys)) return undefined
	return keys["ed25519"]
}

/**
 * The refusal when the log a join read, or the genesis a resumed join stored, is not a space this account founded.
 * It runs after the whole log is read and before anything is written (ADR-0095 §2).
 */
export function untrustedSpaceRefusal(args: {
	readonly account: Account
	readonly unlocked: UnlockedKeys
	readonly whole: WholeLog
	readonly existing: KeysFile | null
}): AppError | undefined {
	const founder: Founder = {
		accountId: args.account.accountId,
		spaceId: args.account.spaceId,
		ed25519: publicKeysOf(args.unlocked.identity).ed25519,
	}
	const offered = isFoundedBy(args.whole.entries[0], founder)
	const stored = args.existing === null || isFoundedBy(args.existing.genesis, founder)
	return offered && stored ? undefined : fail("sync_space_untrusted")
}
