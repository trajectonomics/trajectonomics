import { describe, expect, test } from "bun:test"
import { checkDraft, envelopesHash, signEntry, toHex } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { checkKeys } from "./checks-keys"
import { appendLogEntries, holdEnvelopesOf } from "./device-logread"
import type { DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { envelopesFor, keyCommitHex } from "./member-seal"
import { storeOf } from "./relay"
import { callRelay } from "./relay-calls"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** A copy of space 0 with the genesis log and the epochs its envelopes hold. */
function withGenesis(sim: Sim, deviceIndex: number): DeviceSpace {
	const space = modelOf(sim, deviceIndex).spaces.get(0)
	if (space === undefined) throw new Error(`device ${deviceIndex} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	grantEpochs(sim, space)
	return space
}

/**
 * A `remove` of `target` from space 0, built directly (the generator draws no `remove` yet) and
 * appended through the real relay core as the owner. It starts epoch 2, which the removed account
 * is not a member of at the following state.
 */
function removedAt(sim: Sim, target: number): void {
	const head = storeOf(sim.relay, 0).meta()?.state
	const owner = sim.world.accounts[0]
	const victim = sim.world.accounts[target]
	if (head === undefined || owner === undefined || victim === undefined) throw new Error("no head")
	const body = { account_id: victim.id }
	const draft = checkDraft(head, { author: owner.id, kind: "remove", body })
	if (!draft.ok) throw new Error("the relay log refused the remove draft")
	const plan = draft.plan
	const epoch = head.epoch + 1
	const n = head.n + 1
	const event = {
		tick: 0,
		kind: "member",
		device: 0,
		space: 0,
		op: "remove",
		target,
	} as EventOf<"member">
	const envelopes = envelopesFor(sim, event, 0, n, head.epoch, epoch, plan)
	const entry = signEntry({
		entry: {
			space_id: head.space_id,
			n,
			prev_hash: head.head,
			author: owner.id,
			kind: "remove",
			body,
			epoch,
			key_commit: keyCommitHex(sim, 0, epoch),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: owner.ed25519,
	})
	const reply = callRelay(sim, {
		space: 0,
		author: 0,
		method: "POST",
		op: "log",
		body: {
			entry,
			envelopes: envelopes.map((e) => ({
				recipient: e.recipient,
				epoch: e.epoch,
				sealed: b64(e.sealed),
			})),
		},
	})
	if (reply.status !== 200) throw new Error(`the relay refused the remove: ${reply.status}`)
	removedEntry.set(sim, entry)
}

const removedEntry = new WeakMap<Sim, import("@trajectonomics/sync-core").LogEntry>()

/** The envelopes the relay holds for an account in space 0, as a log read would carry them. */
function heldEnvelopes(sim: Sim, account: number) {
	const id = sim.world.accounts[account]?.id ?? ""
	return storeOf(sim.relay, 0)
		.envelopesOf(id, -1, Number.MAX_SAFE_INTEGER)
		.map((e) => ({ recipient: e.recipient, epoch: e.epoch }))
}

describe("the key-after-leave check", () => {
	test("a copy holds no epoch that started after its account left, and holding one is reported", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const space = withGenesis(sim, 2)
		removedAt(sim, 2)
		const entry = removedEntry.get(sim)
		if (entry === undefined) throw new Error("no remove entry")
		appendLogEntries(space, [entry])
		holdEnvelopesOf(sim, modelOf(sim, 2), space, heldEnvelopes(sim, 2))
		expect([...space.epochs].sort((a, b) => a - b)).toEqual([1])
		checkKeys(sim)
		expect(sim.failures).toEqual([])
		space.epochs.add(2)
		checkKeys(sim)
		expect(sim.failures.map((f) => f.kind)).toEqual(["key-after-leave"])
		expect(sim.failures[0]?.detail).toContain("device 2")
		expect(sim.failures[0]?.detail).toContain("epoch 2")
	})
})

describe("a relay log that does not replay", () => {
	test("is reported as relay-log-does-not-replay instead of folding silently", () => {
		const sim = aSim(3)
		sim.net.faults = false
		withGenesis(sim, 2)
		const head = storeOf(sim.relay, 0).meta()?.state
		const dup = logOf(sim, 0)[0]
		if (head === undefined || dup === undefined) throw new Error("no head or genesis entry")
		const at = logOf(sim, 0).length
		// Straight into the store through the storage port: the relay core would refuse this entry.
		storeOf(sim.relay, 0).appendLog(dup, [], head)
		checkKeys(sim)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["relay-log-does-not-replay"])
		expect(sim.failures[0]?.detail).toBe(`space 0 entry ${at}: bad-n`)
	})
})

describe("the membership-copies check", () => {
	test("a member with no copy once settled is not-joined", () => {
		const sim = aSim(3)
		modelOf(sim, 2).spaces.delete(0)
		finalChecks(sim)
		expect(sim.failures.map((f) => f.kind)).toContain("not-joined")
	})

	test("a copy held by a non-member once settled is not-evicted", () => {
		const sim = aSim(4)
		sim.devices[0]?.join(sim, 1)
		finalChecks(sim)
		expect(sim.failures.map((f) => f.kind)).toContain("not-evicted")
	})
})
