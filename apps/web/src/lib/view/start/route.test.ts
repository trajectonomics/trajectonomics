import { describe, expect, test } from "bun:test"
import { emptyLedger, failedRead, noLedger } from "./fixtures.test-support"
import { account, BLANK_NET_WORTH, withLedger } from "./ledger-fixtures.test-support"
import { START_ACCOUNTS_PATH, START_PATH, startRedirect, startRoute } from "./route"

const oneAccount = () =>
	withLedger(noLedger(), [account("a", "Bank", "asset")], [], BLANK_NET_WORTH)
const archived = () =>
	withLedger(
		noLedger(),
		[{ ...account("a", "Old", "asset"), archivedAt: "2026-01-01" }],
		[],
		BLANK_NET_WORTH,
	)

describe("startRoute", () => {
	test("is welcome with no ledger", () => {
		expect(startRoute(noLedger())).toBe("welcome")
	})

	test("is accounts with an empty ledger", () => {
		expect(startRoute(emptyLedger())).toBe("accounts")
	})

	test("is overview with one account", () => {
		expect(startRoute(oneAccount())).toBe("overview")
	})

	test("counts an archived account", () => {
		expect(startRoute(archived())).toBe("overview")
	})

	test("is overview with a plan and no account", () => {
		expect(startRoute(withLedger(noLedger(), [], ["base"], BLANK_NET_WORTH))).toBe("overview")
	})

	test("is overview when the accounts read failed", () => {
		expect(startRoute(failedRead("accounts"))).toBe("overview")
	})

	test("is overview when the plans read failed", () => {
		expect(startRoute(failedRead("scenarios"))).toBe("overview")
	})
})

function redirect(path: string, input: Partial<Parameters<typeof startRedirect>[0]> = {}) {
	return startRedirect({
		snapshot: emptyLedger(),
		path,
		editable: true,
		accountsSeen: false,
		...input,
	})
}

describe("startRedirect", () => {
	test("does nothing while the Snapshot is not ready", () => {
		expect(redirect("/", { snapshot: null })).toBeNull()
	})

	test("sends every route to Welcome with no ledger, editable or not", () => {
		for (const path of ["/", "/net-worth/", START_ACCOUNTS_PATH]) {
			expect(redirect(path, { snapshot: noLedger() })).toBe(START_PATH)
			expect(redirect(path, { snapshot: noLedger(), editable: false })).toBe(START_PATH)
		}
		expect(redirect(START_PATH, { snapshot: noLedger(), editable: false })).toBeNull()
	})

	test("does nothing where the page cannot write", () => {
		expect(redirect(START_PATH, { editable: false })).toBeNull()
		expect(redirect("/", { editable: false })).toBeNull()
	})

	test("sends Welcome on to Accounts or Home once a ledger exists", () => {
		expect(redirect(START_PATH)).toBe(START_ACCOUNTS_PATH)
		expect(redirect(START_PATH, { snapshot: oneAccount() })).toBe("/")
	})

	test("bounces Home to Accounts once, and never without an editable page", () => {
		expect(redirect("/")).toBe(START_ACCOUNTS_PATH)
		expect(redirect("/", { accountsSeen: true })).toBeNull()
		expect(redirect("/", { editable: false })).toBeNull()
	})

	test("leaves a page of an empty ledger where it is", () => {
		expect(redirect("/net-worth/")).toBeNull()
	})

	test("leaves Accounts alone when a plan exists", () => {
		expect(
			redirect(START_ACCOUNTS_PATH, {
				snapshot: withLedger(noLedger(), [], ["base"], BLANK_NET_WORTH),
			}),
		).toBeNull()
	})
})
