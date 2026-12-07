import type { LogEntry } from "@trajectonomics/sync-core"
import { PAGE_SIZE } from "./encode"
import type { SpaceStore } from "./ports"

/** Every entry of a space's log, from `n` 0. Only the rare paths read it all: an append, a cause, a deletion. */
export function allEntries(store: SpaceStore): LogEntry[] {
	const entries: LogEntry[] = []
	let page: LogEntry[]
	do {
		page = store.logEntries(entries.at(-1)?.n ?? -1, PAGE_SIZE)
		entries.push(...page)
	} while (page.length === PAGE_SIZE)
	return entries
}

/** True when the account was ever a member: it authored an entry, or an entry names it (relay ADR 0001, decision 4). */
export function everMember(store: SpaceStore, accountId: string): boolean {
	return allEntries(store).some(
		(entry) => entry.author === accountId || entry.body["account_id"] === accountId,
	)
}
