import { describe, expect, test } from "bun:test"
import { ACCOUNT_TYPES } from "./account-tree"
import { accountTypeIcon } from "./icons"

describe("the account type's icon", () => {
	test("draws one of the navigation's icons for every type, and a different one for each", () => {
		const icons = ACCOUNT_TYPES.map(accountTypeIcon)
		expect(icons).toEqual(["wallet", "landmark", "receipt", "trending-up", "trending-down"])
		expect(new Set(icons).size).toBe(ACCOUNT_TYPES.length)
	})
})
