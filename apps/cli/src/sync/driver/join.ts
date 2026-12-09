import { toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { KeysFile } from "../keys/keys-file"
import { readKeys, writeKeys } from "../keys/keys-io"
import type { UnlockedKeys } from "../keys/unlock"
import { parseRelayOrigin } from "../relay/origin"
import { runAttempt } from "./attempt"
import { attemptUntilCommitted } from "./cycle"
import {
	type Account,
	accountOf,
	joinRefusal,
	setUpElsewhere,
	untrustedSpaceRefusal,
	wholeLogOf,
} from "./join-checks"
import { type JoinSecret, joinedKeysOf, unlockOf } from "./join-keys"
import { startJoined } from "./join-start"
import type { WholeLog } from "./log-read"
import { type Ambient, type CycleSummary, sessionOf } from "./session"

/** `sync join` (ADR-0095 §1 and §2): the relay, the origin's token, and the password or recovery key. */
export type JoinInput = Ambient & {
	readonly relayOrigin: string
	readonly token: string | null
	readonly secret: JoinSecret
}

export type JoinResult = {
	readonly accountId: string
	readonly spaceId: string
	readonly deviceId: string
	readonly cycle: CycleSummary
}

/** What a join has found on the relay and unlocked, before it writes anything. */
type Found = {
	readonly origin: string
	readonly existing: KeysFile | null
	readonly account: Account
	readonly unlocked: UnlockedKeys
	readonly whole: WholeLog
}

/**
 * Adds this device to the account's personal space (ADR-0095 §2 and §3). Its first pull runs on an in-memory
 * state, and the keys file, the genesis and the pulled records are written together only when the pull
 * commits, so a join cut off midway is finished by running it again.
 */
export async function joinSync(input: JoinInput): Promise<JoinResult | AppError> {
	const origin = parseRelayOrigin(input.relayOrigin)
	if (isAppError(origin)) return origin
	const existing = readKeys(input.home)
	if (isAppError(existing)) return existing
	const refused = joinRefusal(input.db, existing)
	if (refused !== undefined) return refused
	const account = await accountOf(input.relay)
	if (isAppError(account)) return account
	const unlocked = await unlockOf(input.secret, account.bundle, account.accountId)
	if (isAppError(unlocked)) return unlocked
	const whole = await wholeLogOf(input.relay, account.spaceId)
	if (isAppError(whole)) return whole
	if (setUpElsewhere(existing, account)) return fail("sync_already_set_up_elsewhere")
	const untrusted = untrustedSpaceRefusal({ account, unlocked, whole, existing })
	if (untrusted !== undefined) return untrusted
	return joinWith(input, { origin, existing, account, unlocked, whole })
}

/**
 * Writes the keys file, then runs the join's first pull on the state it starts from. The device id is the one
 * an earlier run wrote, so a rerun is the same device.
 */
async function joinWith(input: JoinInput, found: Found): Promise<JoinResult | AppError> {
	const { account, whole } = found
	const deviceId = found.existing?.deviceId ?? toHex(input.random(8))
	const keys = joinedKeysOf({
		origin: found.origin,
		token: input.token,
		accountId: account.accountId,
		spaceId: account.spaceId,
		deviceId,
		unlocked: found.unlocked,
		bundle: account.bundle,
		entries: whole.entries,
		envelopes: whole.envelopes,
	})
	const written = writeKeys(input.home, keys)
	if (written !== undefined) return written
	const session = sessionOf(input, keys)
	const start = await startJoined(session, account.spaceId, whole, account.bundle.version)
	if (isAppError(start)) return start
	// The joined space is the ledger's own: the join writes the device row that names it (ADR-0010, decision 7).
	const cycle = await attemptUntilCommitted(
		session,
		async () => [{ state: start.state, stored: new Map(), logCount: 0, rev: 0, ledger: true }],
		(loaded) => runAttempt(session, loaded, { skipLocalEdits: true, carried: start.accepted }),
	)
	if (isAppError(cycle)) return cycle
	return { accountId: account.accountId, spaceId: account.spaceId, deviceId, cycle }
}
