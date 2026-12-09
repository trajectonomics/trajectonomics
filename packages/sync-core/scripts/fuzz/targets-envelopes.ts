import { fromHex, SyncError, toHex } from "../../src/index"
import { type Envelope, envelopesHash, envelopesValid } from "../../src/log-envelopes"
import { lengthPrefixable } from "../../src/wire-fields"
import { decodeStrict, encodeAs } from "./codec"
import { type Answer, type Inputs, refusedWhen, type Target } from "./target"

type Entry = { readonly recipient: string; readonly epoch: number; readonly sealed: string }

const SEALED_LENGTH = 113

/** The envelopes of a target input, as they are written: each sealed value is hex text. */
function entriesOf(input: Inputs): Entry[] {
	return (input["envelopes"] ?? []) as Entry[]
}

/** The `envelopes` input of a log-append case, with each sealed value as hex. */
export function hexEnvelopes(wireEnvelopes: unknown): unknown[] {
	return (wireEnvelopes as Entry[]).map((envelope) => {
		const bytes = decodeStrict(envelope.sealed, "b64u")
		return {
			recipient: envelope.recipient,
			epoch: envelope.epoch,
			sealed: bytes === undefined ? envelope.sealed : encodeAs(bytes, "hex"),
		}
	})
}

/** A recipient the wire takes (`envelopeOf`): non-empty text that is well formed and fits a u16 prefix. */
const wireRecipient = (recipient: string): boolean =>
	recipient.length > 0 && lengthPrefixable(recipient)

/** An epoch the wire takes (`epochOf`): an integer that fits a u32. */
const wireEpoch = (epoch: number): boolean =>
	Number.isSafeInteger(epoch) && epoch >= 0 && epoch <= 0xffffffff

/** One envelope the wire would accept, so that its list can be hashed. */
const wireEnvelope = (entry: Entry): boolean =>
	wireRecipient(entry.recipient) && wireEpoch(entry.epoch)

function toEnvelopes(input: Inputs): Envelope[] {
	return entriesOf(input).map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: fromHex(envelope.sealed),
	}))
}

function hashErrorOf(list: readonly Envelope[]): string {
	try {
		envelopesHash(list)
		return "none"
	} catch (error) {
		return error instanceof SyncError ? error.code : "other"
	}
}

/** Valid envelopes answer their hash; invalid ones answer `valid: false` and must also refuse to hash. */
export function envelopesAnswer(input: Inputs): Answer {
	if (!entriesOf(input).every(wireEnvelope)) return { valid: false, hashError: "bad-envelope" }
	const list = toEnvelopes(input)
	if (envelopesValid(list)) return { valid: true, hash: toHex(envelopesHash(list)) }
	return { valid: false, hashError: hashErrorOf(list) }
}

/** The envelope rule: 113-byte sealed values, each (recipient, epoch) once, and recipients the wire takes. */
function shouldBeValid(input: Inputs): boolean {
	const entries = entriesOf(input)
	const sized = entries.every(
		(entry) => decodeStrict(entry.sealed, "hex")?.length === SEALED_LENGTH,
	)
	const keys = entries.map((entry) => JSON.stringify([entry.recipient, entry.epoch]))
	return sized && new Set(keys).size === keys.length && entries.every(wireEnvelope)
}

function envelopeInvariant(input: Inputs, answer: Answer): string | undefined {
	if (answer["valid"] !== shouldBeValid(input)) return `valid should be ${shouldBeValid(input)}`
	const hashError = answer["hashError"]
	if (answer["valid"] === false && hashError !== "invalid-input" && hashError !== "bad-envelope") {
		return `envelopesHash accepted invalid envelopes (${String(hashError)})`
	}
	return undefined
}

export const ENVELOPES_TARGET: Target = {
	name: "envelopes",
	op: "envelopes",
	spec: {
		leaves: {
			"envelopes[*].recipient": "text",
			"envelopes[*].epoch": "int",
			"envelopes[*].sealed": "hex113",
		},
		params: ["envelopes"],
		structural: ["envelopes"],
		unordered: ["envelopes"],
		free: ["envelopes"],
	},
	candidates: (v) =>
		v
			.cases("wire.json", "wire-log-append")
			.filter((c) => Array.isArray(c.inputs["envelopes"]) && c.inputs["envelopes"].length > 0)
			.map((c) => ({ name: c.name, input: { envelopes: hexEnvelopes(c.inputs["envelopes"]) } })),
	refused: refusedWhen("valid", false),
	run: async (input) => envelopesAnswer(input),
	invariant: envelopeInvariant,
}
