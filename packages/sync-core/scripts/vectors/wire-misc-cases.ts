import { toBase64url } from "../../src/index"
import { fixed, type Inputs, type VectorCase } from "./helpers"
import { add, buildLog, envelopesFor, genesis, leave } from "./log-builder"
import { casesOf } from "./ops"

/** The envelopes of an entry in their wire form: base64url for the sealed bytes. */
const wireEnvelopes = (epoch: number, sealed?: Uint8Array): Record<string, unknown>[] =>
	envelopesFor(epoch).map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(sealed ?? envelope.sealed),
	}))

const pullCases: Array<[string, Inputs, string]> = [
	[
		"pull: a page of 1000",
		{ cursor: 0, limit: 1000 },
		"A page holds at most 1000 changes, so 1000 is valid.",
	],
	[
		"pull: a page of 1001",
		{ cursor: 0, limit: 1001 },
		"1001 is over the page limit: bad-limit at limit.",
	],
	[
		"pull: a page of 0",
		{ cursor: 0, limit: 0 },
		"A page holds at least one change: bad-limit at limit.",
	],
	["pull: one change after 42", { cursor: 42, limit: 1 }, "A single change from cursor 42. Valid."],
	[
		"pull: a negative cursor",
		{ cursor: -1, limit: 1 },
		"A cursor is a non-negative safe integer: bad-integer at cursor.",
	],
]

/** Pull request and log append cases: the page limit at its edges and the entry's envelope checks. */
export async function miscWireCases(): Promise<VectorCase[]> {
	const genesisEntry = buildLog([genesis("ana")])[0] as unknown as Record<string, unknown>
	const leaveEntry = buildLog([
		genesis("ana"),
		add("ana", "bo", "writer", "all", 1),
		leave("bo", 1),
	])[2] as unknown as Record<string, unknown>
	const appendCases: Array<[string, Inputs, string]> = [
		[
			"log append: genesis with its envelope",
			{ entry: genesisEntry, envelopes: wireEnvelopes(1) },
			"The genesis entry carries envelopes_hash, and its one envelope hashes to it. Valid.",
		],
		[
			"log append: envelope sealed to other bytes",
			{ entry: genesisEntry, envelopes: wireEnvelopes(1, fixed("other sealed", 40)) },
			"The envelope's sealed bytes differ from the ones the entry's envelopes_hash covers, so envelopes-mismatch at envelopes.",
		],
		[
			"log append: a leave with no envelopes",
			{ entry: leaveEntry, envelopes: [] },
			"A leave carries no envelopes_hash and no envelopes. Valid.",
		],
		[
			"log append: a leave with an envelope",
			{ entry: leaveEntry, envelopes: wireEnvelopes(1) },
			"A leave has no envelopes_hash, so it must come with no envelopes: envelopes-mismatch at envelopes.",
		],
		[
			"log append: an unknown kind",
			{ entry: { ...genesisEntry, kind: "boss" }, envelopes: wireEnvelopes(1) },
			"boss is not a kind of entry, so bad-entry at entry.",
		],
		[
			"log append: an epoch above u32",
			{ entry: genesisEntry, envelopes: [{ ...wireEnvelopes(1)[0], epoch: 4294967296 }] },
			"An envelope's epoch is written as a u32, so 2^32 is bad-envelope at epoch.",
		],
		[
			"log append: a lone surrogate in a recipient",
			{ entry: genesisEntry, envelopes: [{ ...wireEnvelopes(1)[0], recipient: "\ud800" }] },
			"A recipient with a lone surrogate has no UTF-8 form, so bad-envelope at recipient.",
		],
	]
	const rows: Array<[string, string, Inputs, string]> = [
		...pullCases.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-pull",
			inputs,
			note,
		]),
		...appendCases.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-log-append",
			inputs,
			note,
		]),
	]
	return casesOf(rows)
}
