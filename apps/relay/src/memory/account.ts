import type { Role } from "@trajectonomics/sync-core"
import type { AccountStore, Hex } from "../core/ports"
import type { AccountData, MemoryState } from "./state"

export function accountStore(read: () => MemoryState, accountId: string): AccountStore {
	const find = (): AccountData | undefined => read().accounts.get(accountId)
	const ensure = (): AccountData => {
		const existing = find()
		if (existing !== undefined) return existing
		const created: AccountData = { spaces: new Map() }
		read().accounts.set(accountId, created)
		return created
	}
	return {
		get: () => find()?.record,
		putBundle(bundle, generationIfNew) {
			const data = ensure()
			const generation = data.record?.generation ?? generationIfNew
			data.record = { generation, bundle, keys_held: false }
		},
		restored(generation: Hex) {
			const data = find()
			if (data?.record === undefined) return
			data.record = {
				generation,
				bundle: data.record.bundle,
				keys_held: data.record.bundle !== null,
			}
		},
		spaces: () =>
			[...(find()?.spaces ?? new Map<Hex, Role>()).entries()]
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
				.map(([space_id, role]) => ({ space_id, role })),
		setMembership(spaceId: Hex, role: Role | null) {
			const data = ensure()
			if (role === null) data.spaces.delete(spaceId)
			else data.spaces.set(spaceId, role)
		},
	}
}
