import { type DeletionNotice, type Envelope, toBase64url } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import type { LogPage } from "../relay/log-calls"
import { refusedByRelay } from "./fail"
import { type Feed, feed } from "./feed"
import { restoreLog } from "./log-restore"
import type { Session } from "./session"

/** An envelope this device opened and keeps, as sync_envelope stores it: its epoch and its sealed text. */
export type Accepted = { readonly epoch: number; readonly sealed: string }

/**
 * The membership log of a pull cycle (ADR-0095 §4 and §9): each page of the log after this device's head,
 * its generation, the envelopes addressed to this account, and a deletion notice. A new generation means the
 * relay was restored, so the entries it lacks are appended after the pages (ADR 0002, decision 11).
 */
export async function membershipStep(session: Session, f: Feed): Promise<Accepted[] | AppError> {
	const pages = await readPages(session, f)
	if (isAppError(pages)) return pages
	return pages.restored ? restoreAndKeep(session, f, pages.accepted) : pages.accepted
}

/** The pages fed so far, and whether any of them came under a generation this device had not recorded. */
type Pages = { readonly accepted: Accepted[]; readonly restored: boolean }

/** Reads and feeds every page after this device's head, stopping when a page deletes the space. */
async function readPages(session: Session, f: Feed): Promise<Pages | AppError> {
	const accepted: Accepted[] = []
	let restored = false
	let after = f.state.remembered.n
	for (;;) {
		const reply = await session.relay.readLog(f.state.spaceId, after)
		if (!reply.ok) return relayError(reply)
		restored = restored || generationChanged(f.state.generation, reply.generation)
		accepted.push(...(await feedPage(session, f, reply.generation, reply.body)))
		if (f.state.deleted || !reply.body.more) break
		if (f.state.remembered.n === after) {
			return refusedByRelay("The sync relay sent a log page this device could not adopt.")
		}
		after = f.state.remembered.n
	}
	return { accepted, restored }
}

/** True when a reply's generation differs from the one this device has recorded (both known). */
export function generationChanged(recorded: string | null, reply: string | null): boolean {
	return recorded !== null && reply !== null && recorded !== reply
}

/** Feeds one page: the generation it came under, its entries, the envelopes for this account, its deletion notice. */
async function feedPage(
	session: Session,
	f: Feed,
	generation: string | null,
	page: LogPage,
): Promise<Accepted[]> {
	await feed(f, { relay: "generation", generation })
	if (page.entries.length > 0) {
		await feed(f, { relay: "log", entries: [...f.state.entries, ...page.entries] })
	}
	const accepted = await acceptedOf(session, f, page.envelopes)
	if (page.notice !== undefined) {
		await feed(f, { relay: "deletion", notice: page.notice as DeletionNotice })
	}
	return accepted
}

/** Feeds the envelopes addressed to this account, and keeps each one the engine opened (its epoch and sealed text). */
async function acceptedOf(
	session: Session,
	f: Feed,
	envelopes: readonly Envelope[],
): Promise<Accepted[]> {
	const accepted: Accepted[] = []
	for (const envelope of envelopes) {
		if (envelope.recipient !== session.keys.accountId) continue
		const sealed = toBase64url(envelope.sealed)
		const out = await feed(f, { relay: "envelope", epoch: envelope.epoch, envelope: sealed })
		if (out.verdicts.some((verdict) => verdict.verdict === "applied")) {
			accepted.push({ epoch: envelope.epoch, sealed })
		}
	}
	return accepted
}

/**
 * After a restore, the entries the relay lacks are appended; the envelopes kept so far are still the answer. A deleted
 * space ended, so nothing is appended for it.
 */
async function restoreAndKeep(
	session: Session,
	f: Feed,
	accepted: Accepted[],
): Promise<Accepted[] | AppError> {
	if (f.state.deleted) return accepted
	const failure = await restoreLog(session, f.state.spaceId)
	return isAppError(failure) ? failure : accepted
}
