import { inviteIdOf, toBase64url, toHex } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"

/** A sharing record's answer as a hand-written expectation: valid, or exactly these problems in order. */
export type Expected =
	| { readonly ok: true }
	| { readonly ok: false; readonly problems: ReadonlyArray<readonly [string, string]> }

export type Row = readonly [string, string, string, Record<string, unknown>, Expected, string]

export const SECRET = fixed("invite secret", 32)
export const INVITE_ID = toHex(inviteIdOf(SECRET))
export const GENESIS = fixed("genesis entry hash", 32)
export const ACCOUNT = "acc-bo"

export const HOUSEHOLD = { kind: "household", name: "Ana and Bo" }
export const SUMMARY = {
	kind: "summary",
	name: "Summary for Mom",
	summaries: ["openjot.month-summary", "openretire.plan-summary"],
}
export const INVITE = {
	space_id: FIX.spaceId,
	secret: toBase64url(SECRET),
	role: "writer",
	history: "all",
	expires_at: 1_800_000_000_000,
}
export const MONTH = {
	month: "2026-11",
	currency: "THB",
	income: "50000.00",
	spending: "32000.50",
	categories: [
		["Food", "12000.00"],
		["Rent", "10000.00"],
		["Transport", "10000.00"],
	],
}
export const PLAN = {
	as_of: "2026-11-30",
	currency: "THB",
	net_worth: "1234567.89",
	stop_work: "2045-06-01",
	safety_net_months: "6.5",
}

export const refused = (...pairs: Array<readonly [string, string]>): Expected => ({
	ok: false,
	problems: pairs,
})
export const OK: Expected = { ok: true }

/** A category list of `count` rows with one amount, named in ascending order so the list is largest first with ties in name order. */
export const manyCategories = (count: number): unknown[] =>
	Array.from({ length: count }, (_, i) => [`Category ${String(i).padStart(2, "0")}`, "1.00"])
