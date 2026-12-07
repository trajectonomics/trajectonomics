import { describe, expect, test } from "bun:test"
import { codeOfAsync } from "../scripts/test-support"
import {
	type PasswordWrap,
	SUITE_1_ARGON2,
	toHex,
	unwrapArkWithPassword,
	wrapArkWithPassword,
} from "./index"
import { openPasswordWrap, wrapArkWithPasswordUnchecked } from "./password-wrap"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 19 + seed) & 0xff)
const ark = rnd(1)(32)
const accountId = "01900000-0000-7000-8000-00000000abcd"
const SMALL = { m: 8192, t: 1, p: 1 }
const THAI_TONE_FIRST = "\u0e01\u0e48\u0e38"
const THAI_SARA_U_FIRST = "\u0e01\u0e38\u0e48"

describe("password wrap", () => {
	test("suite 1 parameters: wraps and unwraps with the right password", async () => {
		const wrap = await wrapArkWithPassword({
			ark,
			password: "correct horse",
			accountId,
			random: rnd(11),
		})
		expect(wrap.argon2).toEqual(SUITE_1_ARGON2)
		expect(toHex(await unwrapArkWithPassword({ wrap, password: "correct horse", accountId }))).toBe(
			toHex(ark),
		)
	})

	test("refuses a wrong password and a different account id", async () => {
		const wrap = await wrapArkWithPasswordUnchecked({
			ark,
			password: "right",
			accountId,
			params: SMALL,
			random: rnd(12),
		})
		expect(
			await codeOfAsync(openPasswordWrap({ wrap, password: "wrong", accountId, params: SMALL })),
		).toBe("authentication-failed")
		expect(
			await codeOfAsync(
				openPasswordWrap({ wrap, password: "right", accountId: "other", params: SMALL }),
			),
		).toBe("authentication-failed")
	})

	test("a device clamps the stored parameters, so a small test wrap does not open through it", async () => {
		const wrap = await wrapArkWithPasswordUnchecked({
			ark,
			password: "right",
			accountId,
			params: SMALL,
			random: rnd(13),
		})
		expect(await codeOfAsync(unwrapArkWithPassword({ wrap, password: "right", accountId }))).toBe(
			"authentication-failed",
		)
		expect(
			toHex(await openPasswordWrap({ wrap, password: "right", accountId, params: SMALL })),
		).toBe(toHex(ark))
	})

	test("a device refuses stored parameters above each ceiling, before it derives a key", async () => {
		const stored = (argon2: PasswordWrap["argon2"]): PasswordWrap => ({
			kind: "password",
			argon2,
			salt: "00".repeat(16),
			sealed: "00".repeat(60),
		})
		for (const argon2 of [
			{ m: 2 ** 21, t: 3, p: 1 },
			{ m: 65536, t: 11, p: 1 },
			{ m: 65536, t: 3, p: 17 },
		]) {
			expect(
				await codeOfAsync(
					unwrapArkWithPassword({ wrap: stored(argon2), password: "x", accountId }),
				),
			).toBe("argon2-params")
		}
	})

	test("refuses a salt of the wrong length", async () => {
		const wrap: PasswordWrap = { kind: "password", argon2: SMALL, salt: "00", sealed: "00" }
		expect(
			await codeOfAsync(openPasswordWrap({ wrap, password: "x", accountId, params: SMALL })),
		).toBe("invalid-input")
	})

	test("refuses an ARK of the wrong length", async () => {
		expect(
			await codeOfAsync(
				wrapArkWithPassword({
					ark: new Uint8Array(31),
					password: "x",
					accountId,
					random: rnd(14),
				}),
			),
		).toBe("invalid-input")
	})

	test("refuses to write parameters below suite 1 or above a ceiling, before it derives a key", async () => {
		for (const params of [
			SMALL,
			{ m: 65536, t: 2, p: 1 },
			{ m: 1048577, t: 3, p: 1 },
			{ m: 65536, t: 11, p: 1 },
			{ m: 65536, t: 3, p: 17 },
		]) {
			expect(
				await codeOfAsync(
					wrapArkWithPassword({ ark, password: "x", accountId, params, random: rnd(15) }),
				),
			).toBe("argon2-params")
		}
	})

	test("a Thai password typed in either mark order wraps and opens the same ARK", async () => {
		const wrap = await wrapArkWithPasswordUnchecked({
			ark,
			password: THAI_TONE_FIRST,
			accountId,
			params: SMALL,
			random: rnd(16),
		})
		expect(
			toHex(
				await openPasswordWrap({
					wrap,
					password: THAI_SARA_U_FIRST,
					accountId,
					params: SMALL,
				}),
			),
		).toBe(toHex(ark))
	})
})
