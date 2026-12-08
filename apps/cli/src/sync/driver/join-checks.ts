import type { Database } from "bun:sqlite"
import { replayLog, type SignedKeyBundle } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import type { KeysFile } from "../keys/keys-file"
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
