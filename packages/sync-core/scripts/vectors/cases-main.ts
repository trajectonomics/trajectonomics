import type { JsonObject } from "../../src/index"
import { jsonRecordCases } from "./cases-record-json"
import { FIX } from "./fixtures"
import { asJson, fixedHex, type Inputs, type VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"

/** The values the negative cases reuse from the bundle, record and envelope vectors. */
export type MainResult = {
	readonly files: Record<string, VectorFile>
	readonly recordOut: JsonObject
	readonly envelopeOut: JsonObject
	readonly bundleSigned: JsonObject
}

export async function mainCases(): Promise<MainResult> {
	const bundleCases = await casesOf([
		[
			"signed bundle with three wraps, safety code and unwraps",
			"bundle",
			{
				accountId: FIX.accountId,
				ark: FIX.ark,
				password: FIX.password,
				recoveryKey: FIX.recoveryKey,
				kitKey: FIX.kitKey,
				kitId: FIX.kitId,
				version: 1,
				random: fixedHex("bundle identity and wraps", 32 + 32 + 24 + 16 + 24 + 24 + 24),
			},
		],
	])

	const recordInputs: Inputs = {
		spaceId: FIX.spaceId,
		spaceKey: FIX.spaceKey,
		indexKey: FIX.indexKey,
		epoch: 2,
		type: "account",
		id: "acct-cash",
		fields: { name: ["Cash", 1], balance: ["1050.00", 4], count: 3, flag: true, none: null },
		device: "device-1",
		authorSeed: FIX.authorSeed,
		author: "alice",
		logHead: FIX.logHead,
		random: fixedHex("record nonce", 24),
	}
	const recordOut = await runCase("record", recordInputs)
	const recordCases = await casesOf([
		["record key derives from the space key", "record-key", { spaceKey: FIX.spaceKey }],
		[
			"blind id of a record",
			"blind-id",
			{ indexKey: FIX.indexKey, type: "account", id: "acct-cash" },
		],
		["record encryption, decryption and change signature", "record", recordInputs],
	])

	const envelopeCases = await casesOf([
		[
			"envelope to a recipient's X25519 key, with its key commitment",
			"envelope",
			{
				recipientPrivate: FIX.recipientPrivate,
				recipientId: "alice-phone",
				spaceId: FIX.spaceId,
				epoch: 2,
				spaceKey: FIX.spaceKey,
				indexKey: FIX.indexKey,
				random: fixedHex("envelope ephemeral", 32),
			},
		],
	])
	const envelopeOut = await runCase("envelope", envelopeCases[0]?.inputs as Inputs)

	return {
		files: {
			"bundle.json": {
				note: "A key bundle: identity keys under the ARK, three wraps, the bundle signature and the safety code (ADR 0003, decisions 5 and 9). The random stream is the identity keys (32 + 32 bytes), then the identity nonce, the password salt and nonce, and the recovery and emergency nonces.",
				cases: bundleCases,
			},
			"record.json": {
				note: "A record: record key, blind id, AAD, plaintext JCS, ciphertext and change signature (ADR 0003, decision 4). The random stream is the record nonce.",
				cases: [...recordCases, ...(await jsonRecordCases())],
			},
			"envelope.json": {
				note: "An HPKE envelope of an epoch's space key and index key, with its key commitment (ADR 0003, decision 3 and ADR 0004). The random stream is the 32-byte ephemeral seed; @hpke/core takes it as `ekm`.",
				cases: envelopeCases,
			},
		},
		recordOut,
		envelopeOut,
		bundleSigned: asJson(bundleCases[0]?.outputs["signed"]),
	}
}
