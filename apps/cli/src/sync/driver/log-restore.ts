import type { LogEntry } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { readLog as readLogRows } from "../store/tables-queue"
import type { WireEnvelope } from "../wire-schemas"
import { refusedByRelay } from "./fail"
import { readWholeLog } from "./log-read"
import type { Session } from "./session"
import { envelopesOf } from "./wire"

/**
 * After a relay restore: appends each log entry the relay lacks, in order, with the envelopes this device
 * stored for it (ADR 0002, decision 11). The relay's entries are the stored entries' prefix, so the entries
 * it lacks are the stored ones after its last.
 */
export async function restoreLog(session: Session, spaceId: string): Promise<AppError | undefined> {
	const whole = await readWholeLog(session.relay, spaceId)
	if (isAppError(whole)) return whole
	for (const row of readLogRows(session.db, spaceId).slice(whole.entries.length)) {
		const entry = JSON.parse(row.entry) as LogEntry
		const stored = row.envelopes === null ? [] : (JSON.parse(row.envelopes) as WireEnvelope[])
		const envelopes = envelopesOf(stored)
		if (envelopes === undefined) {
			return refusedByRelay("This device's stored envelopes for the log are not readable.")
		}
		const reply = await session.relay.appendLog(spaceId, entry, envelopes)
		if (!reply.ok) return relayError(reply)
	}
	return undefined
}
