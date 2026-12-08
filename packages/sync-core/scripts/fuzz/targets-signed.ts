import { fromHex, utf8 } from "../../src/index"
import { parseRecord } from "../../src/record-plaintext"
import { refusedByError, type Target } from "./target"
import { CHANGE_TARGETS } from "./targets-change"

const envelopeOpen: Target = {
	name: "envelope-open",
	op: "envelope-open",
	spec: {
		params: ["recipientId", "spaceId", "epoch", "envelopeHex", "expectedCommit"],
		leaves: {
			recipientId: "text",
			spaceId: "hex16",
			epoch: "int",
			envelopeHex: "hex113 sealed",
			expectedCommit: "hex32",
		},
		bound: ["recipientId", "spaceId", "epoch", "envelopeHex", "expectedCommit"],
	},
	candidates: (v) =>
		v.cases("envelope.json", "envelope").map((c) => ({
			name: c.name,
			input: {
				recipientPrivate: c.inputs["recipientPrivate"],
				recipientId: c.inputs["recipientId"],
				spaceId: c.inputs["spaceId"],
				epoch: c.inputs["epoch"],
				envelopeHex: c.outputs["envelopeHex"],
				expectedCommit: c.outputs["keyCommitHex"],
			},
		})),
	refused: refusedByError,
}

/** The record's decryption, written for its blind id and ciphertext (ADR 0003, decision 4). */
const recordDecrypt: Target = {
	name: "record-decrypt",
	op: "record-decrypt",
	spec: {
		params: ["spaceId", "epoch", "blindId", "ciphertext"],
		leaves: { spaceId: "hex16", epoch: "int", blindId: "hex16", ciphertext: "hex sealed" },
		bound: ["spaceId", "epoch", "blindId", "ciphertext"],
	},
	candidates: (v) =>
		v.cases("record.json", "record").map((c) => ({
			name: c.name,
			input: {
				spaceKey: c.inputs["spaceKey"],
				indexKey: c.inputs["indexKey"],
				spaceId: c.inputs["spaceId"],
				epoch: c.inputs["epoch"],
				blindId: c.outputs["blindIdHex"],
				ciphertext: c.outputs["ciphertextHex"],
			},
		})),
	refused: refusedByError,
}

const aeadOpen: Target = {
	name: "aead-open",
	op: "aead-open",
	spec: {
		params: ["sealedHex", "aadHex"],
		leaves: { sealedHex: "hex sealed", aadHex: "hex" },
		bound: ["sealedHex", "aadHex"],
	},
	candidates: (v) =>
		v.cases("record.json", "record").map((c) => ({
			name: c.name,
			input: {
				key: c.outputs["recordKeyHex"],
				sealedHex: c.outputs["ciphertextHex"],
				aadHex: c.outputs["aadHex"],
			},
		})),
	refused: refusedByError,
}

/** The decrypted record's plaintext, parsed as a record: the JSON the record was written as. */
const recordPlaintext: Target = {
	name: "record-plaintext",
	op: "record-plaintext",
	spec: { json: ["record"], ordered: ["record"], leaves: {}, free: ["record"] },
	candidates: (v) =>
		v.cases("record.json", "record").map((c) => ({
			name: c.name,
			input: {
				record: JSON.parse(new TextDecoder().decode(fromHex(c.outputs["plaintextHex"] as string))),
			},
		})),
	refused: refusedByError,
	run: async (input) => ({ ok: true, record: parseRecord(utf8(JSON.stringify(input["record"]))) }),
}

export const SIGNED_TARGETS: Target[] = [
	...CHANGE_TARGETS,
	envelopeOpen,
	recordDecrypt,
	aeadOpen,
	recordPlaintext,
]
