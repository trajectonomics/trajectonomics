import { authorEntry, type JsonObject, type LogEntry, replayLog, toHex } from "../../src/index"
import { expandInputs } from "../../src/vector-inputs"
import { drawingRandom, keysOf, rowsOf, SPACE } from "./author-base"
import type { Step } from "./author-steps"
import type { Inputs, VectorCase } from "./helpers"
import { LOG_DEFS } from "./log-defs"
import { accountOf, seedOf } from "./log-people"
import { runCase } from "./ops"

/** The expected answer, written by hand: a refusal's problem, or a written entry's epoch, whether it starts one, and its envelopes. */
export type Expected =
	| { readonly problem: string }
	| {
			readonly ok: true
			readonly epoch: number
			readonly newEpoch: boolean
			readonly envelopes: ReadonlyArray<readonly [string, number]>
	  }

export type Row = readonly [
	string,
	LogEntry[],
	string,
	Step,
	Expected,
	string,
	{ readonly held?: readonly number[]; readonly signer?: string }?,
]

/** A `log-author` case: the log, the author and its signature, the epochs it holds, and the random bytes its entry draws. */
export async function authorRow(row: Row): Promise<VectorCase> {
	const [name, log, author, step, expected, note, options] = row
	const replay = replayLog(log, { spaceId: SPACE })
	if (!replay.ok) throw new Error(`${name}: the log does not replay`)
	const held = options?.held ?? Array.from({ length: replay.state.epoch }, (_, i) => i + 1)
	const rec = drawingRandom(name)
	const signer = options?.signer ?? author
	await authorEntry({
		state: replay.state,
		author: { accountId: accountOf(author), signingSeed: seedOf(signer) },
		kind: step.kind,
		body: step.body,
		epochKeys: new Map(held.map((epoch) => [epoch, keysOf(epoch)] as const)),
		random: rec.random,
	})
	const inputs: Inputs = {
		entries: log,
		author: accountOf(author),
		signingSeed: toHex(seedOf(signer)),
		kind: step.kind,
		body: step.body,
		epochKeys: rowsOf(held),
		random: rec.drawn(),
	}
	const outputs = await runCase("log-author", expandInputs(inputs, LOG_DEFS) as Inputs)
	if (!matchesAuthor(outputs, expected)) {
		throw new Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(outputs)}`)
	}
	return { name, op: "log-author", inputs: inputs as JsonObject, outputs, note }
}

export function matchesAuthor(outputs: JsonObject, expected: Expected): boolean {
	if ("problem" in expected)
		return outputs["ok"] === false && outputs["problem"] === expected.problem
	if (outputs["ok"] !== true) return false
	const entry = outputs["entry"] as Record<string, unknown>
	const envelopes = outputs["envelopes"] as Array<{ recipient: string; epoch: number }>
	const pairs = envelopes.map((item) => [item.recipient, item.epoch])
	return (
		entry["epoch"] === expected.epoch &&
		"newEpoch" in outputs === expected.newEpoch &&
		"key_commit" in entry === expected.newEpoch &&
		"envelopes_hash" in entry === expected.envelopes.length > 0 &&
		JSON.stringify(pairs) === JSON.stringify(expected.envelopes)
	)
}

export const ALL = ["acc-ana", "acc-ben", "acc-bo", "acc-cy", "acc-dee", "acc-ed"]

/** The authoring file: each kind of entry the owner, an admin or a writer may write, and every refusal the rules give. */
export const ok = (
	epoch: number,
	newEpoch: boolean,
	envelopes: ReadonlyArray<readonly [string, number]>,
): Expected => ({
	ok: true,
	epoch,
	newEpoch,
	envelopes,
})

export const to = (recipients: readonly string[], epoch: number) =>
	recipients.map((id) => [id, epoch] as const)
