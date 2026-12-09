import { type AppError, isAppError } from "../../errors"
import { keyOf } from "../store/mapping"
import { feedEdits, type Part } from "./attempt-parts"
import { ensureDailyCopy } from "./copy"
import { departureOf } from "./detach"
import { type Feed, feed } from "./feed"
import { membershipStep } from "./log-step"
import { meStep } from "./me-step"
import type { Previous } from "./persist"
import { pullStep } from "./pull-step"
import type { Session } from "./session"

/** The local edits, then the recheck, for every space; a join skips the edits (ADR-0095 §5 and §10). */
export async function recheckAll(parts: readonly Part[], skip: boolean): Promise<void> {
	for (const part of parts) {
		if (part.loaded.ledger && !skip) await feedEdits(part.feed, part.before)
		await feed(part.feed, { client: "recheck" })
	}
}

/**
 * The membership log of every live space, then the account's keys once for the attempt (ADR-0095 §1, §4 and §9). A space
 * already deleted makes no relay call, not even the log read; a space the log step deletes gets no keys step. When no
 * space is live the keys step makes no relay call either.
 */
export async function learnAll(
	session: Session,
	parts: readonly Part[],
): Promise<AppError | undefined> {
	for (const part of parts) {
		if (part.feed.state.deleted) continue
		const accepted = await membershipStep(session, part.feed)
		if (isAppError(accepted)) return accepted
		part.accepted = accepted
	}
	const live = parts.filter((part) => !part.feed.state.deleted).map((part) => part.feed)
	return live.length === 0 ? undefined : meStep(session, live)
}

/** Marks each part whose log shows this account departed (cli ADR-0095 §11), after the log step and before any pull. */
export function markDeparted(session: Session, parts: readonly Part[]): void {
	for (const part of parts) part.departed = departureOf(session, part.feed.state)
}

/**
 * The pages of every live space, after the cursor each holds (ADR-0095 §4). A departed space's pull is skipped, and a
 * deleted space's pages are not asked for.
 */
export async function pullAll(
	session: Session,
	parts: readonly Part[],
): Promise<AppError | undefined> {
	for (const part of parts) {
		if (part.departed !== undefined || part.feed.state.deleted) continue
		const pulled = await pullStep(session, part.feed)
		if (isAppError(pulled)) return pulled
		part.pulled = pulled
	}
	return undefined
}

/** The local edits, then the approval of every held change, in every space (ADR-0095 §8). */
export async function approveAll(parts: readonly Part[]): Promise<void> {
	for (const part of parts) {
		if (part.loaded.ledger) await feedEdits(part.feed, part.before)
		await feed(part.feed, { client: "approve" })
	}
}

/**
 * Every record stored for review is written again, so the Store's checks retry it (ADR-0095 §6). Each one joins the changed
 * records, so the write knows what to apply. With `all`, every record of the space joins them (see `AttemptOptions`).
 */
export function addReviewed(f: Feed, previous: Previous, all = false): void {
	for (const record of previous.stored.values()) {
		if (record.type.startsWith("sync.")) continue
		if (!all && record.review === null) continue
		f.changed.set(keyOf(record.type, record.id), { type: record.type, id: record.id })
	}
}

/**
 * Before any write that reaches the ledger, the daily copy is made (ADR-0095 §3); a failed copy stops the attempt. Only the
 * ledger's space writes ledger rows, so only its changes call for the copy.
 */
export function copyIfWriting(session: Session, parts: readonly Part[]): AppError | undefined {
	const writes = parts.some((part) => part.loaded.ledger && part.feed.changed.size > 0)
	return writes ? ensureDailyCopy(session.home, session.db, session.now()) : undefined
}
