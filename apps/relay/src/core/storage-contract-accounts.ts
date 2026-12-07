import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import { bundleStub } from "./storage-contract-fixtures"

/** Accounts: the key bundle, the generation, the hold after a restore, and the space list. */
export function contractAccounts(makeStorage: () => Storage): void {
	describe("accounts", () => {
		test("an unknown account has no record and no spaces, and is not listed", () => {
			const storage = makeStorage()
			expect(storage.account("acc-ana").get()).toBeUndefined()
			expect(storage.account("acc-ana").spaces()).toEqual([])
			expect(storage.accountIds()).toEqual([])
		})

		test("putBundle creates the record with the given generation, and keeps it on the next put", () => {
			const storage = makeStorage()
			const account = storage.account("acc-ana")
			account.putBundle(bundleStub(), "aa".repeat(16))
			expect(account.get()).toEqual({
				generation: "aa".repeat(16),
				bundle: bundleStub(),
				keys_held: false,
			})
			account.putBundle(bundleStub("bb"), "cc".repeat(16))
			expect(account.get()).toEqual({
				generation: "aa".repeat(16),
				bundle: bundleStub("bb"),
				keys_held: false,
			})
			expect(storage.accountIds()).toEqual(["acc-ana"])
		})

		test("restored gives a new generation, and holds the keys when a bundle is stored", () => {
			const storage = makeStorage()
			const account = storage.account("acc-ana")
			account.putBundle(bundleStub(), "aa".repeat(16))
			account.restored("dd".repeat(16))
			expect(account.get()).toMatchObject({ generation: "dd".repeat(16), keys_held: true })
			storage.account("acc-ben").setMembership("ff".repeat(16), "writer")
			storage.account("acc-ben").restored("ee".repeat(16))
			expect(storage.account("acc-ben").get()).toBeUndefined()
		})

		test("the space list is sorted by space id, and a null role removes a space", () => {
			const storage = makeStorage()
			const account = storage.account("acc-ana")
			account.setMembership("bb".repeat(16), "reader")
			account.setMembership("aa".repeat(16), "owner")
			expect(account.spaces()).toEqual([
				{ space_id: "aa".repeat(16), role: "owner" },
				{ space_id: "bb".repeat(16), role: "reader" },
			])
			account.setMembership("aa".repeat(16), null)
			expect(account.spaces()).toEqual([{ space_id: "bb".repeat(16), role: "reader" }])
		})
	})
}
