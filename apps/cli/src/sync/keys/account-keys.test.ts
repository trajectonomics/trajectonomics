import { beforeAll, describe, expect, it } from "bun:test"
import {
	encodeRecoveryKey,
	type SignedKeyBundle,
	signKeyBundle,
	toHex,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { cryptoRandom } from "../random"
import { type AccountKeys, createAccountKeys } from "./account-keys"
import { unlockWithPassword, unlockWithRecovery } from "./unlock"

const ACCOUNT = "account-under-test"
const PASSWORD = "Ocelot-Harbor-Quill-9162"
const OTHER_PASSWORD = "Lantern-Quartz-Meadow-Violet-2719"

/** The Argon2id derivations take a moment each, so the test budget allows for several. */
const KEY_TIMEOUT_MS = 30_000

/** The code a refusal carries, or undefined when the outcome is a success. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

async function makeKeys(password: string): Promise<AccountKeys> {
	const keys = await createAccountKeys({ password, accountId: ACCOUNT, random: cryptoRandom })
	if (isAppError(keys)) throw new Error(`the keys did not make: ${keys.body.code}`)
	return keys
}

/** The unsigned body of a bundle, re-signed by the same identity with its fields changed. */
function resigned(
	keys: AccountKeys,
	change: Partial<Omit<SignedKeyBundle, "signature">>,
): SignedKeyBundle {
	const { signature: _signature, ...body } = keys.bundle
	return signKeyBundle({
		bundle: { ...body, ...change },
		ed25519Seed: keys.identity.ed25519Seed,
	})
}

describe("account keys", () => {
	let keys: AccountKeys

	beforeAll(async () => {
		keys = await makeKeys(PASSWORD)
	}, KEY_TIMEOUT_MS)

	it("makes a version-1 bundle with a password wrap at suite 1's cost and a recovery wrap", () => {
		expect(keys.bundle.version).toBe(1)
		expect(keys.bundle.suite).toBe(1)
		expect(keys.bundle.wraps.map((wrap) => wrap.kind)).toEqual(["password", "recovery"])
		expect(keys.bundle.wraps[0]).toMatchObject({ argon2: { m: 65536, t: 3, p: 1 } })
		expect(keys.bundle.publicKeys.ed25519).toBe(toHex(keys.identity.ed25519Public))
		expect(keys.recoveryKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/)
	})

	it(
		"unlocks with the sync password and with the recovery key to the same root key",
		async () => {
			const byPassword = await unlockWithPassword(keys.bundle, PASSWORD, ACCOUNT, 1)
			const byRecovery = unlockWithRecovery(keys.bundle, keys.recoveryKey, ACCOUNT, 1)
			if (isAppError(byPassword) || isAppError(byRecovery)) throw new Error("an unlock was refused")
			expect(toHex(byPassword.ark)).toBe(toHex(keys.ark))
			expect(toHex(byRecovery.ark)).toBe(toHex(keys.ark))
			expect(toHex(byPassword.identity.x25519Private)).toBe(toHex(keys.identity.x25519Private))
			expect(toHex(byRecovery.identity.ed25519Seed)).toBe(toHex(keys.identity.ed25519Seed))
		},
		KEY_TIMEOUT_MS,
	)

	it(
		"refuses a wrong sync password with sync_password_wrong",
		async () => {
			expect(codeOf(await unlockWithPassword(keys.bundle, OTHER_PASSWORD, ACCOUNT, 1))).toBe(
				"sync_password_wrong",
			)
		},
		KEY_TIMEOUT_MS,
	)

	it("refuses another valid recovery key, one whose check passes, as sync_recovery_wrong", () => {
		const another = encodeRecoveryKey(cryptoRandom(32))
		expect(codeOf(unlockWithRecovery(keys.bundle, another, ACCOUNT, 1))).toBe("sync_recovery_wrong")
	})

	it("refuses a mistyped recovery key at its check, and text that is not a key, as sync_recovery_wrong", () => {
		const mistyped = keys.recoveryKey.replace(/^./, (first) => (first === "2" ? "3" : "2"))
		expect(codeOf(unlockWithRecovery(keys.bundle, mistyped, ACCOUNT, 1))).toBe(
			"sync_recovery_wrong",
		)
		expect(codeOf(unlockWithRecovery(keys.bundle, "ABCD-EFGH", ACCOUNT, 1))).toBe(
			"sync_recovery_wrong",
		)
		expect(codeOf(unlockWithRecovery(keys.bundle, "", ACCOUNT, 1))).toBe("sync_recovery_wrong")
	})

	it("accepts a recovery key typed in lowercase without its dashes", () => {
		const typed = keys.recoveryKey.replace(/-/g, " ").toLowerCase()
		expect(isAppError(unlockWithRecovery(keys.bundle, typed, ACCOUNT, 1))).toBe(false)
	})

	it("refuses a bundle that is older than the newest version this device has seen", () => {
		expect(codeOf(unlockWithRecovery(keys.bundle, keys.recoveryKey, ACCOUNT, 2))).toBe(
			"sync_keys_corrupt",
		)
	})

	it("accepts a newer bundle signed by the same identity, and refuses a bundle whose version was changed after signing", () => {
		const newer = resigned(keys, { version: 2 })
		expect(isAppError(unlockWithRecovery(newer, keys.recoveryKey, ACCOUNT, 1))).toBe(false)
		const tampered: SignedKeyBundle = { ...keys.bundle, version: 2 }
		expect(codeOf(unlockWithRecovery(tampered, keys.recoveryKey, ACCOUNT, 1))).toBe(
			"sync_keys_corrupt",
		)
	})

	it("refuses a bundle that is for another account", () => {
		expect(codeOf(unlockWithRecovery(keys.bundle, keys.recoveryKey, "someone-else", 1))).toBe(
			"sync_keys_corrupt",
		)
	})
})

describe("account keys: the password rule and the Thai normal form", () => {
	it("refuses a weak password before any key is made", async () => {
		const outcome = await createAccountKeys({
			password: "password1234",
			accountId: ACCOUNT,
			random: cryptoRandom,
		})
		expect(codeOf(outcome)).toBe("sync_password_weak")
	})

	it(
		"unlocks a wrap made from the composed form of a Thai password with the decomposed form",
		async () => {
			const composed = "กู่-Ocelot-Harbor-Quill-9162"
			const decomposed = "กู่-Ocelot-Harbor-Quill-9162"
			const made = await makeKeys(composed)
			const unlocked = await unlockWithPassword(made.bundle, decomposed, ACCOUNT, 1)
			if (isAppError(unlocked))
				throw new Error(`the decomposed form was refused: ${unlocked.body.code}`)
			expect(toHex(unlocked.ark)).toBe(toHex(made.ark))
		},
		KEY_TIMEOUT_MS,
	)

	it(
		"refuses a bundle that names an X25519 key other than the decrypted identity's, even when it is validly signed",
		async () => {
			const keys = await makeKeys(PASSWORD)
			const swapped = signKeyBundle({
				bundle: {
					...keys.bundle,
					publicKeys: { ...keys.bundle.publicKeys, x25519: toHex(new Uint8Array(32).fill(9)) },
				},
				ed25519Seed: keys.identity.ed25519Seed,
			})
			expect(codeOf(unlockWithRecovery(swapped, keys.recoveryKey, ACCOUNT, 1))).toBe(
				"sync_keys_corrupt",
			)
		},
		KEY_TIMEOUT_MS,
	)
})
