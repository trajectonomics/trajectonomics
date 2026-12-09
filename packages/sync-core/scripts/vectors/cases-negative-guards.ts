import {
	type JsonObject,
	type KeyBundle,
	makeIdentity,
	signKeyBundle,
	toHex,
} from "../../src/index"
import { FIX } from "./fixtures"
import { fixed, fixedHex, streamOf, type VectorCase } from "./helpers"
import { LEDGER_ACCOUNTS } from "./ledger-accounts"
import { casesOf } from "./ops"

const leg = (account: string, amount: string, currency = "THB") => ({ account, amount, currency })

/**
 * The random stream the bundle vector gives `makeIdentity` (cases-main.ts). Its first 64 bytes are the
 * identity keys, so this re-derives the bundle's Ed25519 seed for the guard cases below.
 */
const BUNDLE_RANDOM = fixedHex("bundle identity and wraps", 32 + 32 + 24 + 16 + 24 + 24 + 24)

/** The identity the bundle vector's random stream gives, with its Ed25519 seed, so a negative can sign a bundle. */
export function bundleIdentity() {
	return makeIdentity(streamOf(BUNDLE_RANDOM).random)
}

/** Wraps whose stored fields have the wrong type, and parameters that are not integers: each refused with a typed error, never thrown (ADR 0003, decision 5). */
export async function guardCases(
	bundleInputs: JsonObject,
	bundleSigned: JsonObject,
	wrapSuite1: JsonObject,
): Promise<VectorCase[]> {
	const identity = bundleIdentity()
	const body = Object.fromEntries(
		Object.entries(bundleSigned).filter(([key]) => key !== "signature"),
	)
	// Signed over the string "1", so only the version guard refuses it: the signature itself verifies.
	const textVersion = signKeyBundle({
		bundle: { ...body, version: "1" } as unknown as KeyBundle,
		ed25519Seed: identity.ed25519Seed,
	})
	return casesOf([
		[
			"a bundle signed over a text version is refused, though its signature verifies",
			"bundle-verify",
			{ ...bundleInputs, signed: textVersion },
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
		[
			"a password wrap whose stored Argon2id parameters are null is refused, not thrown",
			"password-unwrap",
			{
				wrap: { ...wrapSuite1, argon2: null },
				password: FIX.password,
				accountId: FIX.accountId,
			},
		],
		[
			"a password wrap with no stored Argon2id parameters is refused, not thrown",
			"password-unwrap",
			{
				wrap: Object.fromEntries(Object.entries(wrapSuite1).filter(([key]) => key !== "argon2")),
				password: FIX.password,
				accountId: FIX.accountId,
			},
		],
		[
			"a password wrap with a fractional memory parameter is refused before any derivation",
			"password-open",
			{
				wrap: wrapSuite1,
				password: FIX.password,
				accountId: FIX.accountId,
				...(wrapSuite1["argon2"] as JsonObject),
				m: 1.5,
			},
		],
	])
}
