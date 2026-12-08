import { toHex } from "../../src/index"
import { type Envelope, envelopesHash } from "../../src/log-envelopes"
import { decodeStrict } from "./codec"
import { isObj } from "./ops-types"
import type { Answer, Inputs } from "./target"

type Item = Record<string, unknown>

/** An envelope has exactly its three fields; an extra or missing one is not an envelope. */
const isEnvelopeShaped = (item: unknown): item is Item =>
	isObj(item) && Object.keys(item).sort().join() === "epoch,recipient,sealed"

/** The envelopes as the validator decodes them, or `undefined` when one cannot be. */
function decoded(envelopes: readonly Item[]): Envelope[] | undefined {
	const out: Envelope[] = []
	for (const item of envelopes) {
		const sealed =
			typeof item["sealed"] === "string" ? decodeStrict(item["sealed"], "b64u") : undefined
		if (sealed === undefined) return undefined
		out.push({ recipient: item["recipient"] as string, epoch: item["epoch"] as number, sealed })
	}
	return out
}

function hashOf(envelopes: readonly Envelope[]): string | undefined {
	try {
		return toHex(envelopesHash(envelopes))
	} catch {
		return undefined
	}
}

/**
 * What a log append binds (ADR 0004, decision 2): an accepted append either carries no
 * `envelopes_hash` and no envelopes, or its hash is `envelopesHash` of its envelopes. The hash and
 * the envelopes are bound to each other, not each on its own: dropping both is a well-formed append
 * with no envelopes, which the wire accepts and replay refuses, since the entry's signature covers
 * the hash.
 */
export function logAppendInvariant(input: Inputs, answer: Answer): string | undefined {
	if (answer["valid"] !== true) return undefined
	const entry = input["entry"]
	if (!isObj(entry)) return "accepted an entry that is not an object"
	const envelopes = input["envelopes"]
	if (!Array.isArray(envelopes) || !envelopes.every(isEnvelopeShaped)) {
		return "accepted envelopes that are not a list of envelopes"
	}
	const hash = entry["envelopes_hash"]
	if (hash === undefined) {
		return envelopes.length === 0 ? undefined : "accepted envelopes with no envelopes_hash"
	}
	const list = decoded(envelopes)
	if (list === undefined) return "accepted an envelope whose sealed value does not decode"
	return hashOf(list) === hash ? undefined : "accepted envelopes that do not hash to envelopes_hash"
}
