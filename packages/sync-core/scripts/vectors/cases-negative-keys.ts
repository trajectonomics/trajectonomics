import { type JsonObject, toHex } from "../../src/index"
import type { BasicResult } from "./cases-basic"
import type { MainResult } from "./cases-main"
import { guardCases } from "./cases-negative-guards"
import { hexNegatives } from "./cases-negative-hex"
import type { RecoveryResult } from "./cases-recovery"
import { FIX, RFC8032_PUBLIC, SMALL } from "./fixtures"
import { fixed, type VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** Password, recovery, bundle and JCS inputs that must fail. */
export async function keyNegatives(
	basic: BasicResult,
	recovery: RecoveryResult,
	main: MainResult,
): Promise<VectorCase[]> {
	const { wrapSuite1, wrapSmall } = basic
	const { recoveryText, recoveryWrap } = recovery
	const { bundleSigned } = main
	const recoveryTypo = (recoveryText.charAt(0) === "2" ? "3" : "2") + recoveryText.slice(1)
	const bundleInputs = {
		signed: bundleSigned,
		trustedSigningKey: (bundleSigned["publicKeys"] as JsonObject)["ed25519"] as string,
		accountId: FIX.accountId,
		lastSeenVersion: 1,
	}

	const cases = await casesOf([
		[
			"wrong sync password",
			"password-open",
			{ wrap: wrapSmall, password: "wrong password", accountId: FIX.accountId, ...SMALL },
		],
		[
			"a password wrap with 4 KiB of memory, below 8 KiB per lane, is refused",
			"password-open",
			{ wrap: wrapSmall, password: FIX.password, accountId: FIX.accountId, ...SMALL, m: 4 },
		],
		[
			"a password wrap with 2^32 KiB of memory is refused before any derivation",
			"password-open",
			{ wrap: wrapSmall, password: FIX.password, accountId: FIX.accountId, ...SMALL, m: 2 ** 32 },
		],
		[
			"small wrap cannot be opened through a device (clamped to suite 1)",
			"password-unwrap",
			{ wrap: wrapSmall, password: FIX.password, accountId: FIX.accountId },
		],
		[
			"stored Argon2id memory above 1 GiB is refused",
			"password-unwrap",
			{
				wrap: { ...wrapSuite1, argon2: { m: 2 ** 21, t: 3, p: 1 } },
				password: FIX.password,
				accountId: FIX.accountId,
			},
		],
		["recovery typo fails the check", "recovery-key-decode", { text: recoveryTypo }],
		[
			"recovery key with a missing character is refused",
			"recovery-key-decode",
			{ text: recoveryText.slice(1) },
		],
		[
			"recovery key with a letter outside the alphabet is refused",
			"recovery-key-decode",
			{ text: `U${recoveryText.slice(1)}` },
		],
		[
			"wrong recovery key",
			"recovery-unwrap",
			{
				wrap: recoveryWrap[0]?.outputs["wrap"],
				recoveryKey: toHex(fixed("another recovery key", 32)),
			},
		],
		[
			"bundle older than the last version the device saw is refused",
			"bundle-verify",
			{ ...bundleInputs, lastSeenVersion: 2 },
		],
		[
			"bundle under another key than the device's trusted key is refused",
			"bundle-verify",
			{ ...bundleInputs, trustedSigningKey: RFC8032_PUBLIC },
		],
		[
			"bundle for another account is refused",
			"bundle-verify",
			{ ...bundleInputs, accountId: "another-account" },
		],
		[
			"bundle with a changed wrap is refused",
			"bundle-verify",
			{ ...bundleInputs, signed: { ...bundleSigned, wraps: [] } },
		],
		["JCS refuses a non-integer", "jcs", { value: 0.5 }],
	])
	const guards = await guardCases(bundleInputs, bundleSigned, wrapSuite1)
	return [...cases, ...guards, ...(await hexNegatives(bundleInputs, bundleSigned, wrapSmall))]
}
