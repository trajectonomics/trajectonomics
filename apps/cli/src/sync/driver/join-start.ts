import { formatClock, toBase64url } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { type EngineState, startEngine } from "../engine"
import { feed, newFeed } from "./feed"
import { trustedKeyOf } from "./load"
import type { WholeLog } from "./log-read"
import type { Accepted } from "./log-step"
import { depsOf, type Session } from "./session"

/** A joining device's engine before its first pull: the relay's whole log, and the envelopes it opened. */
export type JoinStart = { readonly state: EngineState; readonly accepted: readonly Accepted[] }

/**
 * The state a join starts from (ADR-0095 §2 and §3): the space's log from genesis, a first pull, and the envelopes
 * addressed to this account opened through the engine. Nothing is written until the join's write. The space is the
 * personal one for `sync join`, and any other space a device starts from its whole log (ADR-0010, decisions 2 and 7).
 */
export async function startJoined(
	session: Session,
	spaceId: string,
	whole: WholeLog,
	version: number,
): Promise<JoinStart | AppError> {
	const { keys } = session
	const state = startEngine({
		me: keys.accountId,
		x25519: keys.x25519Private,
		spaceId,
		log: whole.entries,
		keys: [],
		records: [],
		highestSeq: 0,
		firstPull: true,
		clock: formatClock({ ms: 0, counter: 0, device: keys.deviceId }),
		bundle: {
			accountId: keys.accountId,
			trustedSigningKey: trustedKeyOf(keys),
			lastSeenVersion: version,
		},
		signer: { accountId: keys.accountId, ed25519Seed: keys.ed25519Seed },
		deviceId: keys.deviceId,
		generation: whole.generation,
	})
	const f = newFeed(state, depsOf(session))
	const accepted: Accepted[] = []
	for (const envelope of whole.envelopes) {
		if (envelope.recipient !== keys.accountId) continue
		const sealed = toBase64url(envelope.sealed)
		const out = await feed(f, { relay: "envelope", epoch: envelope.epoch, envelope: sealed })
		if (out.verdicts.some((verdict) => verdict.verdict === "applied")) {
			accepted.push({ epoch: envelope.epoch, sealed })
		}
	}
	return { state: f.state, accepted }
}
