import {
	type AccountIndex,
	type AccountInfo,
	DEDUCTION_KINDS,
	isKnownCurrency,
	type Leg,
	parseAmount,
} from "./ledger"

/** How an app may show a transaction (ADR 0006, decision 4). */
export type Shape = "simple" | "transfer" | "salary" | "split"

type Placed = { readonly leg: Leg; readonly info: AccountInfo }

/**
 * Derives a transaction's shape from its legs and their accounts. A leg on an account not in
 * `accounts` makes the shape `split`. The caller reports the unknown account. The stored `shape` is
 * only a hint, so a device uses this result, not the stored one.
 */
export function shapeOf(legs: readonly Leg[], accounts: AccountIndex): Shape {
	const placed: Placed[] = []
	for (const leg of legs) {
		const info = Object.hasOwn(accounts, leg.account) ? accounts[leg.account] : undefined
		if (info === undefined) return "split"
		placed.push({ leg, info })
	}
	if (placed.length === 2) return twoLegShape(placed) ?? "split"
	return isSalary(placed) ? "salary" : "split"
}

function twoLegShape(placed: readonly Placed[]): Shape | undefined {
	const wallets = placed.filter((p) => isWallet(p.info)).length
	const categories = placed.filter((p) => isCategory(p.info)).length
	if (wallets === 2) return "transfer"
	if (wallets === 1 && categories === 1) return "simple"
	return undefined
}

function isSalary(placed: readonly Placed[]): boolean {
	const income = placed.filter((p) => p.info.type === "income")
	const pay = placed.filter((p) => p.info.type === "asset")
	const deductions = placed.filter((p) => p.info.type !== "income" && p.info.type !== "asset")
	if (income.length !== 1 || pay.length !== 1 || deductions.length === 0) return false
	const gross = income[0]!
	const net = pay[0]!
	return (
		gross.info.kind === "salary" &&
		signOf(gross.leg) < 0 &&
		signOf(net.leg) > 0 &&
		deductions.every((p) => DEDUCTION_KINDS.includes(p.info.kind ?? ""))
	)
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
