import { expect } from "bun:test"
import {
	type Argon2Params,
	type PasswordWrap,
	SUITE_1_ARGON2,
	unwrapArkWithPassword,
} from "../../src/index"
import { openPasswordWrap } from "../../src/password-wrap"
import { codeOfAsync } from "../test-support"
import { loadVectors } from "./vectors"

const FAST_MS = 50

/** Stored parameters an attacker could send: each must fail on the parameters alone, before any Argon2 work. */
const LENGTHS: Array<readonly [string, Partial<Argon2Params>]> = [
	["m = 2^32", { m: 2 ** 32 }],
	["m = 2^53", { m: 2 ** 53 }],
	["m = 1048577", { m: 1048577 }],
	["t = 2^32", { t: 2 ** 32 }],
	["p = 0", { p: 0 }],
	["p = 2^32", { p: 2 ** 32 }],
]

async function timed(call: () => Promise<unknown>): Promise<{ code: string; ms: number }> {
	const start = performance.now()
	const code = await codeOfAsync(call())
	return { code, ms: performance.now() - start }
}

/** Every untrusted length fails fast with `argon2-params`, through both the device path and the test path. */
export async function lengthProbe(): Promise<void> {
	const [seed] = loadVectors().cases("password.json", "password-open")
	const wrap = seed?.inputs["wrap"] as PasswordWrap
	const password = seed?.inputs["password"] as string
	const accountId = seed?.inputs["accountId"] as string
	for (const [label, override] of LENGTHS) {
		const params = { ...SUITE_1_ARGON2, ...override }
		const device = await timed(() =>
			unwrapArkWithPassword({ wrap: { ...wrap, argon2: params }, password, accountId }),
		)
		const test = await timed(() => openPasswordWrap({ wrap, password, accountId, params }))
		expect({ label, path: "unwrapArkWithPassword", code: device.code }).toEqual({
			label,
			path: "unwrapArkWithPassword",
			code: "argon2-params",
		})
		expect(device.ms).toBeLessThan(FAST_MS)
		expect({ label, path: "openPasswordWrap", code: test.code }).toEqual({
			label,
			path: "openPasswordWrap",
			code: "argon2-params",
		})
		expect(test.ms).toBeLessThan(FAST_MS)
	}
}
