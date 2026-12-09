import {
	entryHash,
	equalBytes,
	fromBase64url,
	type LogEntry,
	replayLog,
} from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { JoinRow } from "../store/joins"
import { readWholeLog, type WholeLog } from "./log-read"
import { codeMatches, codeOfKeys } from "./safety-code"
import type { Session } from "./session"
import { isNotMember } from "./start-space"
import { isAdmitted, meOf, trustedAs } from "./trust"

/** The space's whole log, for an accept; a relay that withholds it means this account was not admitted (ADR 0010, decision 2). */
export async function joinLog(session: Session, spaceId: string): Promise<WholeLog | AppError> {
	const whole = await readWholeLog(session.relay, spaceId)
	if (isAppError(whole) && isNotMember(whole)) return fail("sync_not_admitted")
	return whole
}

/**
 * Checks a space's log against the link and the inviter's safety code, before anything is written (ADR 0010, decisions 2
 * and 3): it replays, starts at the link's genesis, names this account in an `add` the inviter wrote, and the inviter's
 * safety code is the one the person read out.
 */
export function logRefusal(
	session: Session,
	join: JoinRow,
	whole: WholeLog,
	code: string,
): AppError | undefined {
	const genesis = fromBase64url(join.genesis)
	const replay = replayLog(whole.entries, { spaceId: join.spaceId })
	if (genesis === undefined || !replay.ok || !startsAt(whole.entries, genesis)) {
		return fail("sync_space_untrusted")
	}
	const me = meOf(session.keys)
	if (!isAdmitted(whole.entries, me)) return fail("sync_not_admitted")
	if (!trustedAs(whole.entries, me, { genesis, inviter: join.inviter })) {
		return fail("sync_space_untrusted")
	}
	const inviter = replay.state.members.find((member) => member.account_id === join.inviter)
	if (inviter === undefined) return fail("sync_space_untrusted")
	return codeMatches(code, codeOfKeys(inviter.public_keys)) ? undefined : fail("sync_code_mismatch")
}

function startsAt(entries: readonly LogEntry[], genesis: Uint8Array): boolean {
	const first = entries[0]
	return first !== undefined && equalBytes(entryHash(first), genesis)
}
