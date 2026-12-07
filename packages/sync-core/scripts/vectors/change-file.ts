import type { JsonObject } from "../../src/index"
import { FIX } from "./fixtures"
import { fixedHex, type Inputs, type VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"

const FIELDS: Inputs = {
	spaceId: FIX.spaceId,
	author: "acc-ana",
	epoch: 2,
	logHead: FIX.logHead,
	blindId: fixedHex("change blind id", 16),
	ciphertext: fixedHex("change ciphertext", 41),
}

const withCause = (cause: number | "restore" | undefined): Inputs =>
	cause === undefined ? {} : { cause }

const signing = (cause?: number | "restore" | undefined): Inputs => ({
	authorSeed: FIX.authorSeed,
	...FIELDS,
	...withCause(cause),
})

const verifying = (signed: JsonObject, cause?: number | "restore"): Inputs => ({
	publicKeyHex: signed["publicKeyHex"],
	signatureHex: signed["signatureHex"],
	...FIELDS,
	...withCause(cause),
})

/** Change signatures with each cause (ADR 0003, decision 4 and ADR 0002, decision 5). */
export async function changeFile(): Promise<VectorFile> {
	const plain = await runCase("change-sign", signing())
	const five = await runCase("change-sign", signing(5))
	const restore = await runCase("change-sign", signing("restore"))
	const signings: Array<[string, number | "restore" | undefined, string]> = [
		["no cause", undefined, "The signed bytes end in the tag 0x00, which is no cause."],
		["cause 5", 5, "A log entry number signs as the tag 0x01 then u32be(5)."],
		["cause 0", 0, "Log entry 0 signs as 0x01 then four zero bytes, unlike no cause (0x00)."],
		["cause restore", "restore", "restore signs as the tag 0x02."],
		["a cause past u32", 4294967296, "2^32 is not a u32, so no signature is made: invalid-input."],
	]
	const cases = await casesOf([
		...signings.map(([name, cause, note]): [string, string, Inputs, string] => [
			`change signature with ${name}`,
			"change-sign",
			signing(cause),
			note,
		]),
		[
			"change signed with cause 5 verifies with cause 5",
			"change-verify",
			verifying(five, 5),
			"The signature covers the cause it was made with. verifies true.",
		],
		[
			"change signed with cause restore verifies with cause restore",
			"change-verify",
			verifying(restore, "restore"),
			"verifies true.",
		],
		[
			"change signed with no cause fails once cause restore is added",
			"change-verify",
			verifying(plain, "restore"),
			"A relay that adds a restore cause to an ordinary change breaks its signature. verifies false.",
		],
		[
			"change signed with no cause fails with cause 5",
			"change-verify",
			verifying(plain, 5),
			"A cause added after signing breaks the signature. verifies false.",
		],
		[
			"change signed with cause 5 fails with cause 6",
			"change-verify",
			verifying(five, 6),
			"A changed cause breaks the signature. verifies false.",
		],
		[
			"change signed with cause 5 fails with no cause",
			"change-verify",
			verifying(five),
			"A removed cause breaks the signature. verifies false.",
		],
	])
	return {
		note: "Change signatures (ADR 0003, decision 4): the signed bytes end in one cause tag byte, 0x00 for no cause, 0x01 then u32be(n) for a log entry number, and 0x02 for restore. Each signature is made by the author's seed over these bytes, and a case that changes the cause must fail to verify.",
		cases,
	}
}
