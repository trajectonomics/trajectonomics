import type { JsonObject } from "../../src/index"
import { FIX, SMALL, THAI_SARA_U_FIRST, THAI_TONE_FIRST } from "./fixtures"
import { fixedHex, type VectorCase } from "./helpers"
import { casesOf, runCase } from "./ops"

/**
 * A Thai password typed in both orders of its two combining marks. NFC puts them in one canonical
 * order, so both orders derive one key, and a wrap made in one order opens in the other.
 */
export async function thaiCases(): Promise<VectorCase[]> {
	const wrapped = await runCase("password-wrap", {
		ark: FIX.ark,
		password: THAI_TONE_FIRST,
		accountId: FIX.accountId,
		random: fixedHex("password-wrap thai", 40),
		...SMALL,
	})
	return casesOf([
		[
			"Thai password, sara u first: Argon2id key",
			"password-kdf",
			{ password: THAI_SARA_U_FIRST, salt: fixedHex("argon2 salt", 16), ...SMALL },
		],
		[
			"Thai password, tone mark first: the same Argon2id key",
			"password-kdf",
			{ password: THAI_TONE_FIRST, salt: fixedHex("argon2 salt", 16), ...SMALL },
		],
		[
			"a wrap made with the tone mark first opens with sara u first",
			"password-open",
			{
				wrap: wrapped["wrap"] as JsonObject,
				password: THAI_SARA_U_FIRST,
				accountId: FIX.accountId,
				...SMALL,
			},
		],
	])
}
