import { toHex } from "../../src/index"
import type { BasicResult } from "./cases-basic"
import type { MainResult } from "./cases-main"
import type { RecoveryResult } from "./cases-recovery"
import { FIX, SMALL } from "./fixtures"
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

	return casesOf([
		[
			"wrong sync password",
			"password-open",
			{ wrap: wrapSmall, password: "wrong password", accountId: FIX.accountId, ...SMALL },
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
			"bundle with a rolled-back version",
			"bundle-verify",
			{ signed: { ...bundleSigned, version: 0 } },
		],
		["bundle with a changed wrap", "bundle-verify", { signed: { ...bundleSigned, wraps: [] } }],
		["JCS refuses a non-integer", "jcs", { value: 0.5 }],
	])
}
