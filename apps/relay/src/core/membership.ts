import type { Member } from "@trajectonomics/sync-core"
import type { Storage } from "./ports"
import type { Effect } from "./request"

/** One `membership` effect per account whose role differs between two member lists; `null` when the account is gone. */
export function roleEffects(
	spaceId: string,
	before: readonly Member[],
	after: readonly Member[],
): Effect[] {
	const ids = [...new Set([...before, ...after].map((member) => member.account_id))].sort()
	return ids.flatMap((accountId) => {
		const was = before.find((member) => member.account_id === accountId)?.role ?? null
		const now = after.find((member) => member.account_id === accountId)?.role ?? null
		return was === now
			? []
			: [{ kind: "membership" as const, account_id: accountId, space_id: spaceId, role: now }]
	})
}

/** Applies the `membership` effects to the accounts' space lists, as the adapter does in the same transaction. */
export function applyMembership(storage: Storage, effects: readonly Effect[]): void {
	for (const effect of effects) {
		if (effect.kind === "membership") {
			storage.account(effect.account_id).setMembership(effect.space_id, effect.role)
		}
	}
}
