import { toHex } from "../../src/index"
import type { BasicResult } from "./cases-basic"
import type { MainResult } from "./cases-main"
import { keyNegatives } from "./cases-negative-keys"
import { negativeValues } from "./cases-negative-values"
import { jsonRecordNegatives } from "./cases-record-json"
import type { RecoveryResult } from "./cases-recovery"
import { FIX } from "./fixtures"
import { fixed, flipLastByte, type VectorCase, type VectorFile } from "./helpers"
import { casesOf } from "./ops"

/** Inputs that must fail. Each case changes one value of a positive vector, and names the code. */
export async function negativeFile(
	basic: BasicResult,
	recovery: RecoveryResult,
	main: MainResult,
): Promise<VectorFile> {
	const {
		recordKeyHex,
		recordCiphertext,
		recordAadHex,
		recordBlind,
		recordBase,
		otherBlind,
		envelopeHex,
		envelopeInfoHex,
		commitEpoch3,
		envelopeOut,
	} = await negativeValues(main)

	const records: VectorCase[] = await casesOf([
		[
			"tampered AAD",
			"aead-open",
			{ key: recordKeyHex, sealedHex: recordCiphertext, aadHex: flipLastByte(recordAadHex) },
		],
		[
			"wrong epoch",
			"record-decrypt",
			{ ...recordBase, epoch: 3, blindId: recordBlind, ciphertext: recordCiphertext },
		],
		[
			"moved blind id",
			"record-decrypt",
			{ ...recordBase, blindId: otherBlind, ciphertext: recordCiphertext },
		],
		[
			"wrong index key",
			"record-decrypt",
			{
				...recordBase,
				indexKey: toHex(fixed("another index key", 32)),
				blindId: recordBlind,
				ciphertext: recordCiphertext,
			},
		],
		[
			"key does not match its commitment",
			"envelope-open",
			{
				recipientPrivate: FIX.recipientPrivate,
				recipientId: "alice-phone",
				spaceId: FIX.spaceId,
				epoch: 2,
				envelopeHex,
				expectedCommit: commitEpoch3,
			},
		],
		[
			"wrong recipient key",
			"envelope-open",
			{
				recipientPrivate: toHex(fixed("another recipient", 32)),
				recipientId: "alice-phone",
				spaceId: FIX.spaceId,
				epoch: 2,
				envelopeHex,
				expectedCommit: envelopeOut["keyCommitHex"],
			},
		],
		[
			"unknown suite byte",
			"aead-open",
			{ key: recordKeyHex, sealedHex: `02${recordCiphertext.slice(2)}`, aadHex: recordAadHex },
		],
		[
			"HPKE value with a flipped byte",
			"hpke-open",
			{
				recipientPrivate: FIX.recipientPrivate,
				info: envelopeInfoHex,
				sealedHex: flipLastByte(envelopeHex),
			},
		],
	])

	const keys = await keyNegatives(basic, recovery, main)
	return {
		note: "Inputs that must fail, with the code each failure carries. Each case's inputs come from a positive vector, with one value changed.",
		cases: [...records, ...(await jsonRecordNegatives()), ...keys],
	}
}
