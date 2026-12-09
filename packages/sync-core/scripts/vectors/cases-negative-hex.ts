import { type JsonObject, type KeyBundle, signKeyBundle } from "../../src/index"
import { bundleIdentity } from "./cases-negative-guards"
import { FIX, SMALL } from "./fixtures"
import { fixedHex, type VectorCase } from "./helpers"
import { uppercaseHex } from "./hex-case"
import { casesOf, runCase } from "./ops"

/**
 * Hex that is not lowercase must fail (ADR 0010, decision 4). The bundle's signature, its x25519 key
 * (re-signed by the bundle's own key, so only the case of the key is wrong), a recovery and an emergency
 * wrap's sealed value, and a password wrap's salt. Each case changes the case of one hex text and nothing else.
 */
export async function hexNegatives(
	bundleInputs: JsonObject,
	bundleSigned: JsonObject,
	wrapSmall: JsonObject,
): Promise<VectorCase[]> {
	const keys = bundleSigned["publicKeys"] as JsonObject
	const unsigned = Object.fromEntries(
		Object.entries(bundleSigned).filter(([key]) => key !== "signature"),
	)
	const bundleAtUpperX25519 = signKeyBundle({
		bundle: {
			...unsigned,
			publicKeys: { ...keys, x25519: uppercaseHex(keys["x25519"]) },
		} as unknown as KeyBundle,
		ed25519Seed: bundleIdentity().ed25519Seed,
	})
	const recovery = (
		await runCase("recovery-wrap", {
			ark: FIX.ark,
			recoveryKey: FIX.recoveryKey,
			random: fixedHex("recovery-wrap", 24),
		})
	)["wrap"] as JsonObject
	const emergency = (bundleSigned["wraps"] as JsonObject[])[2] as JsonObject
	return casesOf([
		[
			"a bundle whose signature is uppercase hex is not valid",
			"bundle-verify",
			{
				...bundleInputs,
				signed: { ...bundleSigned, signature: uppercaseHex(bundleSigned["signature"]) },
			},
		],
		[
			"a bundle properly signed over an uppercase x25519 key is not valid",
			"bundle-verify",
			{ ...bundleInputs, signed: bundleAtUpperX25519 },
		],
		[
			"a recovery wrap with uppercase sealed hex is refused",
			"recovery-unwrap",
			{
				wrap: { kind: "recovery", sealed: uppercaseHex(recovery["sealed"]) },
				recoveryKey: FIX.recoveryKey,
			},
		],
		[
			"an emergency kit wrap with uppercase sealed hex is refused",
			"emergency-unwrap",
			{
				wrap: { ...emergency, sealed: uppercaseHex(emergency["sealed"]) },
				kitKey: FIX.kitKey,
			},
		],
		[
			"a password wrap with an uppercase salt is refused",
			"password-open",
			{
				wrap: { ...wrapSmall, salt: uppercaseHex(wrapSmall["salt"]) },
				password: FIX.password,
				accountId: FIX.accountId,
				...SMALL,
			},
		],
	])
}
