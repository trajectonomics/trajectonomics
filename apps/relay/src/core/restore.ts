import { drawBytes, type Random, toHex } from "@trajectonomics/sync-core"
import type { Storage } from "./ports"

/** Gives every space and every account a new generation, so no device reaches restored data under the old one (relay ADR 0001, decision 13). */
export function markRestored(storage: Storage, random: Random): void {
	for (const spaceId of storage.spaceIds()) {
		storage.space(spaceId).setGeneration(toHex(drawBytes(random, 16)))
	}
	for (const accountId of storage.accountIds()) {
		storage.account(accountId).restored(toHex(drawBytes(random, 16)))
	}
}
