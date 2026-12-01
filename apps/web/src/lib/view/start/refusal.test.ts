import { describe, expect, test } from "bun:test"
import type { ErrorBody } from "../../contract"
import { ADDED_ROW, addRefusal, ledgerRefusal } from "./refusal"

/** A CLI refusal with a message and a hint, at an optional path. */
function cli(code: string, path?: string): ErrorBody {
	return { code, exitCode: 2, message: `The CLI says ${code}.`, hint: "Try this next.", path }
}

describe("an add's refusal", () => {
	test("names row 1's name and value, and never another row or field", () => {
		expect(ADDED_ROW).toBe(1)
		expect(addRefusal(cli("account_name_taken", "document.accounts.1.name"), null).field).toBe(
			"name",
		)
		expect(
			addRefusal(cli("valuation_value_negative", "document.accounts.1.value"), null).field,
		).toBe("value")
		for (const path of [
			"document.accounts.0.name",
			"document.against",
			"document.accounts.10.value",
			"parent",
		]) {
			expect(addRefusal(cli("invalid_input", path), null).field, path).toBeNull()
		}
		expect(addRefusal(cli("invalid_input"), null).field).toBeNull()
	})

	test("keeps the CLI's message and hint", () => {
		expect(addRefusal(cli("account_name_taken", "document.accounts.1.name"), null)).toEqual({
			field: "name",
			message: "The CLI says account_name_taken.",
			hint: "Try this next.",
			fromCli: true,
		})
	})

	test("says busy in the page's words", () => {
		expect(addRefusal(cli("database_busy"), null)).toEqual({
			field: null,
			message: "Busy with another change — try again.",
			hint: null,
			fromCli: false,
		})
	})

	test("falls back to the page's sentence when no failure is carried", () => {
		expect(addRefusal(null, "Nothing was saved.")).toEqual({
			field: null,
			message: "Nothing was saved.",
			hint: null,
			fromCli: false,
		})
		expect(addRefusal(null, null).message).toBe("Nothing was saved. Try again.")
	})

	test("does not mark a server code as the CLI's words", () => {
		expect(addRefusal(cli("no_ledger"), null).fromCli).toBe(false)
	})
})

describe("a create-ledger refusal", () => {
	test("names no field, even at a row's name", () => {
		expect(addRefusal(cli("account_name_taken", "document.accounts.1.name"), null).field).toBe(
			"name",
		)
		expect(
			ledgerRefusal(cli("account_name_taken", "document.accounts.1.name"), null).field,
		).toBeNull()
	})

	test("keeps the CLI's words and hint for a ledger code", () => {
		for (const code of [
			"default_home_refused",
			"permission_denied",
			"not_a_directory",
			"disk_full",
			"database_corrupt",
		]) {
			expect(ledgerRefusal(cli(code), null), code).toEqual({
				field: null,
				message: `The CLI says ${code}.`,
				hint: "Try this next.",
				fromCli: true,
			})
		}
	})

	test("is the page's fallback when no failure reached it", () => {
		expect(ledgerRefusal(null, "The ledger could not be made.").message).toBe(
			"The ledger could not be made.",
		)
	})
})
