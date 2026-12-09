import type { SpaceStore, Storage } from "../core/index"
import { createMemoryStorage } from "../memory/index"

/** The store methods that change data. A store another object owns throws on each of them. */
const WRITES = new Set<PropertyKey>([
	"create",
	"appendLog",
	"dropEnvelopes",
	"writeChanges",
	"addRate",
	"setGeneration",
	"deleteSpace",
	"dropLog",
	"prune",
	"putInvite",
	"deleteInvite",
	"setJoinRequest",
	"clearJoinRequest",
	"dropInvitesOf",
	"dropExpiredInvites",
])

/** A store for a space another object owns: every read is empty, and every write throws. */
function foreignStore(spaceId: string): SpaceStore {
	const empty = createMemoryStorage().space(spaceId)
	return new Proxy(empty, {
		get(target, prop) {
			if (WRITES.has(prop)) {
				return () => {
					throw new Error(`space ${spaceId} is held by another object`)
				}
			}
			const value: unknown = Reflect.get(target, prop)
			return typeof value === "function" ? value.bind(target) : value
		},
	})
}

/** The storage a `SpaceObject` offers the core: its own space's store, and an empty absent store for any other id. */
export function spaceObjectStorage(own: Storage, ownId: string): Storage {
	return {
		space: (spaceId) => (spaceId === ownId ? own.space(spaceId) : foreignStore(spaceId)),
		account: () => {
			throw new Error("a space object holds no account")
		},
		spaceIds: () => own.spaceIds().filter((id) => id === ownId),
		accountIds: () => [],
	}
}

/** The storage an `AccountObject` offers the core: its own account, and no space. */
export function accountObjectStorage(own: Storage, ownId: string): Storage {
	return {
		space: () => {
			throw new Error("an account object holds no space")
		},
		account: (accountId) => {
			if (accountId !== ownId) throw new Error(`account ${accountId} is held by another object`)
			return own.account(accountId)
		},
		spaceIds: () => [],
		accountIds: () => [ownId],
	}
}
