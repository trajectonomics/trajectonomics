import { FIX } from "./fixtures"
import { fixedHex, type VectorCase, type VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"

/** Recovery keys, and the ARK under a recovery key or an emergency kit. */
export type RecoveryResult = {
	readonly files: Record<string, VectorFile>
	readonly recoveryText: string
	readonly recoveryWrap: VectorCase[]
}

export async function recoveryCases(): Promise<RecoveryResult> {
	const recoveryText = (await runCase("recovery-key-encode", { keyHex: FIX.recoveryKey }))[
		"text"
	] as string
	const recoveryKeyVectors = await casesOf([
		[
			"recovery key encodes as 14 groups of four",
			"recovery-key-encode",
			{ keyHex: FIX.recoveryKey },
		],
		["recovery key decodes from its own text", "recovery-key-decode", { text: recoveryText }],
		[
			"lowercase, spaces and the O, I and L aliases decode to the same key",
			"recovery-key-decode",
			{
				text: recoveryText.toLowerCase().replace(/0/g, "o").replace(/1/g, "l").replace(/-/g, " "),
			},
		],
		[
			"a single-character typo fails the check",
			"recovery-key-decode",
			{ text: (recoveryText.charAt(0) === "2" ? "3" : "2") + recoveryText.slice(1) },
		],
	])

	const recoveryWrap = await casesOf([
		[
			"recovery wrap of the ARK",
			"recovery-wrap",
			{ ark: FIX.ark, recoveryKey: FIX.recoveryKey, random: fixedHex("recovery-wrap", 24) },
		],
	])
	const emergencyWrap = await casesOf([
		[
			"emergency kit wrap of the ARK",
			"emergency-wrap",
			{
				ark: FIX.ark,
				kitKey: FIX.kitKey,
				kitId: FIX.kitId,
				random: fixedHex("emergency-wrap", 24),
			},
		],
	])

	const files: Record<string, VectorFile> = {
		"recovery-key.json": {
			note: "Recovery keys: 32 bytes as 56 Crockford base32 characters with a 24-bit check (ADR 0003, decision 6).",
			cases: recoveryKeyVectors,
		},
		"recovery-wrap.json": {
			note: "The ARK wrapped under a recovery key, and under an emergency kit key. Random streams list the nonce only.",
			cases: [...recoveryWrap, ...emergencyWrap],
		},
	}
	return { files, recoveryText, recoveryWrap }
}
