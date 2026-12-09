import { type JsonObject, LABELS, type LabelName } from "../../src/index"
import { thaiCases } from "./cases-thai"
import { FIX, SMALL, SUITE_1_PARAMS } from "./fixtures"
import { fixedHex, type VectorFile } from "./helpers"
import { arrayNest, objectNest } from "./nested"
import { casesOf, runCase } from "./ops"

/** Labels, JCS and the password wrap, and the wraps later vectors reuse. */
export type BasicResult = {
	readonly files: Record<string, VectorFile>
	readonly wrapSuite1: JsonObject
	readonly wrapSmall: JsonObject
}

export async function basicCases(): Promise<BasicResult> {
	const labels = await casesOf(
		(Object.keys(LABELS) as LabelName[]).map((name) => [`label ${name}`, "label", { name }]),
	)
	const jcs = await casesOf([
		[
			"null, booleans, strings, integers",
			"jcs",
			{ value: { z: [null, true, false, "é", -0, 42], a: "" } },
		],
		["keys sort by UTF-16 code units", "jcs", { value: { "～": 1, "\u{1f600}": 2, b: 3, a: 4 } }],
		["non-integer is refused", "jcs", { value: 1.5 }],
		["unsafe integer is refused", "jcs", { value: 9007199254740992 }],
		["a lone surrogate is refused", "jcs", { value: "\ud800" }],
		["64 nested arrays are canonical", "jcs", { value: arrayNest(64) }],
		["65 nested arrays are refused", "jcs", { value: arrayNest(65) }],
		["65 nested objects are refused", "jcs", { value: objectNest(65) }],
	])

	const passwordAtSuite1 = {
		ark: FIX.ark,
		password: FIX.password,
		accountId: FIX.accountId,
		random: fixedHex("password-wrap suite 1", 40),
		...SUITE_1_PARAMS,
	}
	const passwordAtSmall = {
		ark: FIX.ark,
		password: FIX.password,
		accountId: FIX.accountId,
		random: fixedHex("password-wrap small", 40),
		...SMALL,
	}
	const wrapSuite1 = (await runCase("password-wrap", passwordAtSuite1))["wrap"] as JsonObject
	const wrapSmall = (await runCase("password-wrap", passwordAtSmall))["wrap"] as JsonObject
	const password = await casesOf([
		[
			"Argon2id KDF at suite 1 (64 MiB, 3 passes)",
			"password-kdf",
			{ password: FIX.password, salt: fixedHex("argon2 salt", 16), ...SUITE_1_PARAMS },
		],
		[
			"Argon2id KDF at small test parameters (8 MiB, 1 pass)",
			"password-kdf",
			{ password: FIX.password, salt: fixedHex("argon2 salt", 16), ...SMALL },
		],
		["password wrap at suite 1", "password-wrap", passwordAtSuite1],
		[
			"password wrap opens at suite 1",
			"password-open",
			{ wrap: wrapSuite1, password: FIX.password, accountId: FIX.accountId, ...SUITE_1_PARAMS },
		],
		["password wrap at small test parameters", "password-wrap", passwordAtSmall],
		[
			"small wrap opens with explicit parameters, never through a device",
			"password-open",
			{ wrap: wrapSmall, password: FIX.password, accountId: FIX.accountId, ...SMALL },
		],
	])

	return {
		files: {
			"labels.json": {
				note: "Every purpose label of ADR 0003, decision 3, as UTF-8 bytes.",
				cases: labels,
			},
			"jcs.json": {
				note: "RFC 8785 canonical JSON for the subset ADR 0003, decision 4 allows.",
				cases: jcs,
			},
			"password.json": {
				note: "Argon2id at suite 1 (64 MiB, 3 passes, 1 lane) and at small test parameters (8 MiB, 1 pass). Each wrap's random stream is a 16-byte salt then a 24-byte nonce. A device clamps stored parameters to suite 1, so the small wrap opens only with explicit parameters. The Thai cases type one password in both orders of its combining marks: the password is NFC-normalised first (ADR 0003, decision 7).",
				cases: [...password, ...(await thaiCases())],
			},
		},
		wrapSuite1,
		wrapSmall,
	}
}
