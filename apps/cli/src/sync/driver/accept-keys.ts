import { type LogEntry, replayLog } from "@trajectonomics/sync-core"
import { type AppError, fail } from "../../errors"

/** The epochs an accept must hold keys for: the first its `add` gave it, through the replayed head's epoch. */
export type EpochSpan = { readonly first: number; readonly head: number }

/**
 * The epoch span this account's latest `add` entitles it to (ADR 0004, decision 2): epoch 1 when the `add` gave it
 * every epoch (`history: "all"`), otherwise the epoch that `add` started, which a `from-now` add does. Undefined when
 * the log does not replay or no `add` names the account.
 */
export function epochSpanOf(
	entries: readonly LogEntry[],
	accountId: string,
	spaceId: string,
): EpochSpan | undefined {
	const whole = replayLog(entries, { spaceId })
	if (!whole.ok) return undefined
	const at = entries.findLastIndex(
		(entry) => entry.kind === "add" && entry.body["account_id"] === accountId,
	)
	if (at === -1) return undefined
	const add = entries[at] as LogEntry
	if (add.body["history"] === "all") return { first: 1, head: whole.state.epoch }
	const started = replayLog(entries.slice(0, at + 1), { spaceId })
	return started.ok ? { first: started.state.epoch, head: whole.state.epoch } : undefined
}

/**
 * Refuses an accept whose envelopes left this device without a key the `add` promised (ADR 0010, decision 2): a relay
 * that withholds a later epoch's envelope must not talk the device into a space whose history it cannot read.
 */
export function missingKeyRefusal(
	span: EpochSpan,
	held: ReadonlySet<number>,
): AppError | undefined {
	for (let epoch = span.first; epoch <= span.head; epoch++) {
		if (!held.has(epoch)) return fail("sync_missing_epoch_key")
	}
	return undefined
}
