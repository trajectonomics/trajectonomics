import type { LogEntry, Role } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import type { Device } from "./device-types"
import { roleIn, writes } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/** A re-sign a device owes: the entry that calls for it, and the member whose records it re-signs (ADR 0002, decision 4). */
export type Pending = { readonly space: number; readonly entry: number; readonly target: string }

/** The first entry, in space and entry order, that this device's account owes a re-sign for and has not done. */
export function pendingResign(sim: Sim, device: Device): Pending | undefined {
	const me = accountOf(sim, device).id
	for (const space of [...device.spaces.values()].sort((a, b) => a.index - b.index)) {
		const state = logStateOf(sim, space)
		if (state === undefined) continue
		const writer = writes(roleIn(state, me))
		for (let index = 1; index < space.log.length; index++) {
			if (space.resignDone.has(index)) continue
			const target = resignTarget(space.log, index, me, writer)
			if (target !== undefined) return { space: space.index, entry: index, target }
		}
	}
	return undefined
}

/**
 * The member a log entry obliges this account to re-sign: a `remove` or a writing-taking `set-role` this
 * account wrote, or a `key-change` that replaced this account's own key while it still writes (ADR 0002).
 */
function resignTarget(log: readonly LogEntry[], index: number, me: string, writer: boolean): string | undefined {
	const entry = log[index]
	if (entry === undefined) return undefined
	const target = String(entry.body["account_id"] ?? "")
	if (entry.kind === "remove" && entry.author === me && target !== me) return target
	if (entry.kind === "set-role" && entry.author === me && target !== me) {
		const granted = entry.body["role"] as Role
		return writes(roleBefore(log, index, target)) && !writes(granted) ? target : undefined
	}
	if (entry.kind === "key-change" && target === me && writer) {
		return keyReplaced(log, index, me) ? me : undefined
	}
	return undefined
}

/** The role an account held just before an entry, read from the entries before it. */
function roleBefore(log: readonly LogEntry[], index: number, account: string): Role | undefined {
	let role: Role | undefined
	for (const entry of log.slice(0, index)) {
		if (entry.body["account_id"] !== account) continue
		if (entry.kind === "genesis") role = "owner"
		else if (entry.kind === "add" || entry.kind === "set-role") role = entry.body["role"] as Role
		else if (entry.kind === "remove") role = undefined
	}
	return role
}

/** Whether a key-change at `index` replaces the signing key the account used before it (ADR 0004, decision 9). */
function keyReplaced(log: readonly LogEntry[], index: number, account: string): boolean {
	const entry = log[index]
	const next = (entry?.body["public_keys"] as { readonly ed25519: string } | undefined)?.ed25519
	let before: string | undefined
	for (const earlier of log.slice(0, index)) {
		if (earlier.body["account_id"] !== account) continue
		const keys = earlier.body["public_keys"] as { readonly ed25519: string } | undefined
		if (keys !== undefined) before = keys.ed25519
	}
	return before !== undefined && next !== undefined && before !== next
}
