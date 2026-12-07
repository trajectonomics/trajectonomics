import type { JsonObject, Kind } from "@trajectonomics/sync-core"
import { keysFor, person } from "./test-people"

/** One planned membership entry. `epoch` is the epoch the entry leaves the space in; `to` names who its envelopes are for (ana by default). */
export type Step = {
	readonly by: string
	readonly kind: Kind
	readonly body: JsonObject
	readonly epoch: number
	readonly to?: readonly string[]
}

export const genesis = (name: string): Step => ({
	by: name,
	kind: "genesis",
	body: { account_id: person(name).id, public_keys: keysFor(name) },
	epoch: 1,
})

export type AddOptions = { readonly history?: "all" | "from-now"; readonly to?: readonly string[] }

export const add = (
	by: string,
	name: string,
	role: string,
	epoch = 1,
	options: AddOptions = {},
): Step => ({
	by,
	kind: "add",
	body: {
		account_id: person(name).id,
		public_keys: keysFor(name),
		role,
		history: options.history ?? "all",
	},
	epoch,
	...(options.to === undefined ? {} : { to: options.to }),
})

export const setRole = (by: string, name: string, role: string, epoch: number): Step => ({
	by,
	kind: "set-role",
	body: { account_id: person(name).id, role },
	epoch,
})

export const remove = (by: string, name: string, epoch: number): Step => ({
	by,
	kind: "remove",
	body: { account_id: person(name).id },
	epoch,
})

export const leave = (name: string, epoch: number): Step => ({
	by: name,
	kind: "leave",
	body: {},
	epoch,
})

export const rotate = (by: string, epoch: number): Step => ({ by, kind: "rotate", body: {}, epoch })

export const transfer = (by: string, name: string, epoch: number): Step => ({
	by,
	kind: "transfer",
	body: { account_id: person(name).id },
	epoch,
})

/** A key change is signed by the author's current key: `by`'s own, for a member changing their keys. */
export const keyChange = (by: string, name: string, keyName: string, epoch: number): Step => ({
	by,
	kind: "key-change",
	body: { account_id: person(name).id, public_keys: keysFor(keyName) },
	epoch,
})
