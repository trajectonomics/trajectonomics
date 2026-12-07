import { type JsonObject, toHex } from "../../src/index"
import { fixed, type VectorCase } from "./helpers"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })

/** Wraps whose stored fields have the wrong type: each is refused with a typed error, never thrown (ADR 0003, decision 5). */
export async function guardCases(
	bundleInputs: JsonObject,
	bundleSigned: JsonObject,
): Promise<VectorCase[]> {
	return casesOf([
		[
			"a bundle whose version is text is refused, not a stack overflow",
			"bundle-verify",
			{ ...bundleInputs, signed: { ...bundleSigned, version: "1" } },
		],
		[
			"a leg whose currency is a list is on no listed account, so the shape is split",
			"ledger-shape",
			{
				legs: [{ account: "kbank", amount: "-120.00", currency: ["THB"] }, leg("food", "120.00")],
				accounts: LEDGER_ACCOUNTS,
			},
		],
		[
			"a recovery wrap with no sealed value is refused, not thrown",
			"recovery-unwrap",
			{ wrap: { kind: "recovery" }, recoveryKey: toHex(fixed("another recovery key", 32)) },
		],
		[
			"an emergency kit wrap whose kit id is not text is refused, not thrown",
			"emergency-unwrap",
			{
				wrap: { kind: "emergency", kitId: 7, sealed: "00".repeat(48) },
				kitKey: toHex(fixed("another kit key", 32)),
			},
		],
	])
}
