import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	hkdf,
	LABELS,
	seal,
	toHex,
	unwrapArkWithEmergencyKit,
	unwrapArkWithRecoveryKey,
	utf8,
	wrapArkWithEmergencyKit,
	wrapArkWithRecoveryKey,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 19 + seed) & 0xff)
const ark = rnd(1)(32)
const recoveryKey = rnd(2)(32)
const kitKey = rnd(3)(32)
const kitId = "kit-1"

describe("recovery and emergency wraps", () => {
	test("the recovery wrap opens with its key and refuses another", () => {
		const wrap = wrapArkWithRecoveryKey({ ark, recoveryKey, random: rnd(15) })
		expect(toHex(unwrapArkWithRecoveryKey({ wrap, recoveryKey }))).toBe(toHex(ark))
		expect(codeOf(() => unwrapArkWithRecoveryKey({ wrap, recoveryKey: rnd(16)(32) }))).toBe(
			"authentication-failed",
		)
	})

	test("the recovery wrap refuses a key or an ARK of the wrong length", () => {
		expect(
			codeOf(() =>
				wrapArkWithRecoveryKey({ ark, recoveryKey: new Uint8Array(31), random: rnd(17) }),
			),
		).toBe("invalid-input")
		expect(
			codeOf(() =>
				wrapArkWithRecoveryKey({ ark: new Uint8Array(3), recoveryKey, random: rnd(17) }),
			),
		).toBe("invalid-input")
		const wrap = wrapArkWithRecoveryKey({ ark, recoveryKey, random: rnd(18) })
		expect(codeOf(() => unwrapArkWithRecoveryKey({ wrap, recoveryKey: new Uint8Array(31) }))).toBe(
			"invalid-input",
		)
	})

	test("the emergency wrap opens with its kit key and kit id, and refuses another", () => {
		const wrap = wrapArkWithEmergencyKit({ ark, kitKey, kitId, random: rnd(19) })
		expect(toHex(unwrapArkWithEmergencyKit({ wrap, kitKey }))).toBe(toHex(ark))
		expect(codeOf(() => unwrapArkWithEmergencyKit({ wrap, kitKey: rnd(20)(32) }))).toBe(
			"authentication-failed",
		)
		expect(
			codeOf(() => unwrapArkWithEmergencyKit({ wrap: { ...wrap, kitId: "kit-2" }, kitKey })),
		).toBe("authentication-failed")
		expect(
			codeOf(() =>
				wrapArkWithEmergencyKit({ ark, kitKey: new Uint8Array(31), kitId, random: rnd(21) }),
			),
		).toBe("invalid-input")
		expect(codeOf(() => unwrapArkWithEmergencyKit({ wrap, kitKey: new Uint8Array(31) }))).toBe(
			"invalid-input",
		)
	})

	test("a wrap that holds something other than a 32-byte ARK is refused", () => {
		const key = hkdf({
			ikm: recoveryKey,
			salt: new Uint8Array(0),
			info: utf8(LABELS.arkRecovery),
			length: 32,
		})
		const sealed = seal({
			key,
			plaintext: new Uint8Array(16),
			aad: utf8(LABELS.arkRecovery),
			random: rnd(22),
		})
		expect(
			codeOf(() =>
				unwrapArkWithRecoveryKey({
					wrap: { kind: "recovery", sealed: toHex(sealed) },
					recoveryKey,
				}),
			),
		).toBe("invalid-input")
	})
})
