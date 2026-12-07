import { concat, lengthPrefixed } from "../../src/bytes"
import { toBase64url, u32be } from "../../src/index"
import type { Inputs, VectorCase } from "./helpers"
import { fixed } from "./helpers"
import { envelopesFor } from "./log-builder"
import { casesOf } from "./ops"

/** The envelopes of an entry in their wire form: base64url for the sealed bytes. */
const wireEnvelopes = (epoch: number, sealed?: Uint8Array): Record<string, unknown>[] =>
	envelopesFor(epoch).map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(sealed ?? envelope.sealed),
	}))

const GENESIS = { log: "valid", at: 0 }
const LEAVE = { log: "valid", at: 5 }
const ENVELOPE_A = envelopesFor(1)[0]?.sealed ?? new Uint8Array()
const ENVELOPE_B = (epoch: number): Uint8Array => fixed(`sealed for bo ${epoch}`, 113)

const appendCases: Array<[string, Inputs, string]> = [
	[
		"log append: genesis with its envelope",
		{ entry: GENESIS, envelopes: wireEnvelopes(1) },
		"Its one envelope hashes to the entry's envelopes_hash. Valid.",
	],
	[
		"log append: envelope sealed to other bytes",
		{ entry: GENESIS, envelopes: wireEnvelopes(1, fixed("other sealed", 113)) },
		"The sealed bytes differ from the hash: envelopes-mismatch at envelopes.",
	],
	[
		"log append: a sealed value of 112 bytes",
		{ entry: GENESIS, envelopes: wireEnvelopes(1, fixed("short sealed", 112)) },
		"A sealed value is exactly 113 bytes: bad-length at sealed.",
	],
	[
		"log append: two envelopes merged into one",
		{
			entry: GENESIS,
			envelopes: [
				{
					recipient: "acc-ana",
					epoch: 1,
					sealed: toBase64url(
						concat(ENVELOPE_A, lengthPrefixed("acc-bo"), u32be(1), ENVELOPE_B(1)),
					),
				},
			],
		},
		"acc-bo's envelope folded into acc-ana's sealed bytes: 238 bytes, so bad-length at sealed. Length keeps the hash injective.",
	],
	[
		"log append: one recipient and epoch sent twice",
		{
			entry: GENESIS,
			envelopes: [...wireEnvelopes(1), ...wireEnvelopes(1, ENVELOPE_B(1))],
		},
		"Two envelopes for one (recipient, epoch): duplicate-envelope at envelopes.",
	],
	[
		"log append: more than 2048 envelopes",
		{ entry: GENESIS, envelopes: { repeat: wireEnvelopes(1)[0], count: 2049 } },
		"More than 2048 envelopes: too-many-envelopes at envelopes.",
	],
	[
		"log append: a leave with no envelopes",
		{ entry: LEAVE, envelopes: [] },
		"A leave has no envelopes. Valid.",
	],
	[
		"log append: a leave with an envelope",
		{ entry: LEAVE, envelopes: wireEnvelopes(1) },
		"A leave has no envelopes_hash, so envelopes are refused: envelopes-mismatch at envelopes.",
	],
	[
		"log append: an unknown kind",
		{ entry: { kind: "boss" }, envelopes: wireEnvelopes(1) },
		"An entry of an unknown kind: bad-entry at entry.",
	],
	[
		"log append: an epoch above u32",
		{ entry: GENESIS, envelopes: [{ ...wireEnvelopes(1)[0], epoch: 4294967296 }] },
		"An epoch above u32: bad-envelope at epoch.",
	],
	[
		"log append: a lone surrogate in a recipient",
		{ entry: GENESIS, envelopes: [{ ...wireEnvelopes(1)[0], recipient: "\ud800" }] },
		"A lone surrogate has no UTF-8 form: bad-envelope at recipient.",
	],
]

/** Log append cases: the entry's envelopes at the edges of ADR 0004 decision 2 and their wire checks. */
export async function logAppendCases(): Promise<VectorCase[]> {
	return casesOf(
		appendCases.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-log-append",
			inputs,
			note,
		]),
	)
}
