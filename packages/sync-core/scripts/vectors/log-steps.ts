import { accountOf, keysBody, type Step } from "./log-people"

export const genesis = (name: string): Step => ({
	by: name,
	kind: "genesis",
	body: keysBody(name),
	epoch: 1,
})

export const add = (
	by: string,
	name: string,
	role: string,
	history: "all" | "from-now",
	epoch: number,
): Step => ({
	by,
	kind: "add",
	body: { ...keysBody(name), role, history },
	epoch,
})

export const setRole = (by: string, name: string, role: string, epoch: number): Step => ({
	by,
	kind: "set-role",
	body: { account_id: accountOf(name), role },
	epoch,
})

export const remove = (by: string, name: string, epoch: number): Step => ({
	by,
	kind: "remove",
	body: { account_id: accountOf(name) },
	epoch,
})

export const leave = (name: string, epoch: number): Step => ({
	by: name,
	kind: "leave",
	body: {},
	epoch,
})

export const rotate = (by: string, epoch: number): Step => ({
	by,
	kind: "rotate",
	body: {},
	epoch,
})

export const keyChange = (by: string, name: string, keyName: string, epoch: number): Step => ({
	by,
	kind: "key-change",
	body: keysBody(name, keyName),
	epoch,
})

export const transfer = (by: string, name: string, epoch: number, signer?: string): Step => ({
	by,
	...(signer === undefined ? {} : { signer }),
	kind: "transfer",
	body: { account_id: accountOf(name) },
	epoch,
})
