import {
	type AccountIndex,
	type AccountInfo,
	DEDUCTION_KINDS,
	isKnownCurrency,
	type Leg,
	parseAmount,
} from "./ledger"
import { accountOf } from "./ledger-legs"

/** How an app may show a transaction (ADR 0006, decision 4). */
export type Shape = "simple" | "transfer" | "salary" | "split"

type Placed = { readonly leg: Leg; readonly info: AccountInfo }

/**
 * Derives a transaction's shape from its legs and their accounts. A leg on an account not in
 * `accounts` makes the shape `split`, and so does a second leg on an account the transaction
 * already uses. The caller reports the unknown account. Callers resolve `merged_into` (ADR 0006,
 * decision 7) before they call, so a leg on a merged account is judged on its target. The stored
 * `shape` is only a hint, so a device uses this result, not the stored one.
 */
export function shapeOf(legs: readonly Leg[], accounts: AccountIndex): Shape {
	if (!legs.every(wellFormedLeg)) return "split"
	if (new Set(legs.map((leg) => leg.account)).size !== legs.length) return "split"
	const placed: Placed[] = []
	for (const leg of legs) {
		const info = accountOf(accounts, leg.account)
		if (info === undefined) return "split"
		placed.push({ leg, info })
	}
	if (placed.length === 2) return twoLegShape(placed) ?? "split"
	return isSalary(placed) ? "salary" : "split"
}

/** A leg with text account, amount and currency. One that is not is on no listed account, so the shape is split. */
function wellFormedLeg(leg: unknown): leg is Leg {
	if (typeof leg !== "object" || leg === null) return false
	const { account, amount, currency } = leg as Record<string, unknown>
	return typeof account === "string" && typeof amount === "string" && typeof currency === "string"
}

function twoLegShape(placed: readonly Placed[]): Shape | undefined {
	const wallets = placed.filter((p) => isWallet(p.info)).length
	const categories = placed.filter((p) => isCategory(p.info)).length
	if (wallets === 2) return "transfer"
	if (wallets === 1 && categories === 1) return "simple"
	return undefined
}

/**
 * A salary: the deduction legs are picked by kind, whatever their type, and must be positive. The
 * rest is exactly one `asset` leg (net pay) and one `income` leg of kind `salary` (gross pay), which
 * must be negative.
 */
function isSalary(placed: readonly Placed[]): boolean {
	const deductions = placed.filter((p) => isDeduction(p.info))
	const pay = placed.filter((p) => !isDeduction(p.info))
	const gross = pay.filter((p) => p.info.type === "income")
	const net = pay.filter((p) => p.info.type === "asset")
	if (deductions.length === 0 || pay.length !== 2 || gross.length !== 1 || net.length !== 1) {
		return false
	}
	const [grossLeg, netLeg] = [gross[0]!, net[0]!]
	return (
		grossLeg.info.kind === "salary" &&
		signOf(grossLeg.leg) < 0 &&
		signOf(netLeg.leg) > 0 &&
		deductions.every((p) => signOf(p.leg) > 0)
	)
}

function isDeduction(info: AccountInfo): boolean {
	return DEDUCTION_KINDS.includes(info.kind ?? "")
}

function isWallet(info: AccountInfo): boolean {
	return info.type === "asset" || info.type === "liability"
}

function isCategory(info: AccountInfo): boolean {
	return info.type === "income" || info.type === "expense"
}

function signOf(leg: Leg): number {
	if (!isKnownCurrency(leg.currency)) return 0
	const minor = parseAmount(leg.amount, leg.currency)
	return minor === null ? 0 : Math.sign(Number(minor))
}
