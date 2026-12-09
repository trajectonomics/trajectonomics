import {
	compareUtf8,
	type Envelope,
	keyCommit,
	SEALED_BYTES,
	toHex,
} from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import type { EventOf } from "./events"
import { bytesFrom, mix, seeded } from "./random"
import type { Sim } from "./sim-types"

/**
 * The envelopes an entry carries, as sync-core's `sealAll` shapes them: an entry that starts an
 * epoch carries one at the new epoch for every member of the planned state; otherwise an `add`
 * with history all carries one for the new member at each existing epoch; a `key-change` carries
 * one that re-seals the current epoch to its target; otherwise none. The sealed bytes are model
 * bytes (`SALT.member`): the relay checks their length and hash, never what they seal.
 */
export function envelopesFor(
	sim: Sim,
	event: EventOf<"member">,
	space: number,
	n: number,
	currentEpoch: number,
	epoch: number,
	plan: {
		readonly startsEpoch: boolean
		readonly state: { readonly members: readonly { readonly account_id: string }[] }
	},
): Envelope[] {
	if (plan.startsEpoch) {
		return [...plan.state.members]
			.sort((a, b) => compareUtf8(a.account_id, b.account_id))
			.map((member) => envelopeFor(sim, space, n, member.account_id, epoch))
	}
	if (event.op === "key-change") {
		const known = event.target === undefined ? undefined : sim.world.accounts[event.target]
		return known === undefined ? [] : [envelopeFor(sim, space, n, known.id, currentEpoch)]
	}
	if (event.op !== "add" || event.target === undefined) return []
	const target = sim.world.accounts[event.target]
	if (target === undefined) return []
	const out: Envelope[] = []
	for (let held = 1; held <= currentEpoch; held++) {
		out.push(envelopeFor(sim, space, n, target.id, held))
	}
	return out
}

function envelopeFor(
	sim: Sim,
	space: number,
	n: number,
	recipient: string,
	epoch: number,
): Envelope {
	const recipientIndex = sim.world.accounts.findIndex((account) => account.id === recipient)
	if (recipientIndex < 0) throw new Error(`no account ${recipient} to seal an envelope for`)
	const sealed = bytesFrom(
		seeded(mix(sim.seed, SALT.member, space, n, recipientIndex, epoch)),
		SEALED_BYTES,
	)
	return { recipient, epoch, sealed }
}

/** The commitment of the epoch an entry starts, from the keyring for that epoch, as `initial-log.ts` does. */
export function keyCommitHex(sim: Sim, space: number, epoch: number): string {
	const ring = sim.world.keyring
	return toHex(
		keyCommit({
			spaceId: ring.spaceId(space),
			epoch,
			spaceKey: ring.spaceKey(space, epoch),
			indexKey: ring.indexKey(space),
		}),
	)
}
