import type { JsonValue } from "./jcs"
import { type AccountIndex, type AccountInfo, isKnownCurrency, parseAmount } from "./ledger"
import type { Problem } from "./ledger-problem"

/** Checks the legs of a transaction: shape, amounts, zero legs and the per-currency balance. */
export function checkLegs(
	legs: JsonValue | undefined,
	accounts: AccountIndex | undefined,
	problems: Problem[],
): void {
	if (!Array.isArray(legs) || legs.length < 2) {
		problems.push({ code: "bad-legs", field: "legs" })
		return
	}
	const totals = new Map<string, bigint>()
	let every = true
	for (const [index, leg] of legs.entries()) {
		const checked = checkLeg(leg, index, accounts, problems)
		if (checked === undefined) every = false
		else totals.set(checked.currency, (totals.get(checked.currency) ?? 0n) + checked.minor)
	}
	if (every && [...totals.values()].some((total) => total !== 0n)) {
		problems.push({ code: "unbalanced", field: "legs" })
	}
}

function checkLeg(
	leg: JsonValue,
	index: number,
	accounts: AccountIndex | undefined,
	problems: Problem[],
): { currency: string; minor: bigint } | undefined {
	const parts = legParts(leg)
	if (parts === undefined) {
		problems.push({ code: "bad-leg", leg: index })
		return undefined
	}
	const account = accounts === undefined ? undefined : accountOf(accounts, parts.account)
	if (accounts !== undefined && account === undefined) {
		problems.push({ code: "unknown-account", leg: index })
	}
	if (!isKnownCurrency(parts.currency)) {
		problems.push({ code: "unknown-currency", leg: index })
		return undefined
	}
	if (account !== undefined && account.currency !== parts.currency) {
		problems.push({ code: "currency-mismatch", leg: index })
	}
	const minor = parseAmount(parts.amount, parts.currency)
	if (minor === null) {
		problems.push({ code: "bad-amount", leg: index })
		return undefined
	}
	if (minor === 0n) problems.push({ code: "zero-leg", leg: index })
	return { currency: parts.currency, minor }
}

/** The account a name lists, or `undefined` when it is not listed or its entry is null. */
export function accountOf(accounts: AccountIndex, name: string): AccountInfo | undefined {
	return Object.hasOwn(accounts, name) ? (accounts[name] ?? undefined) : undefined
}

function legParts(
	leg: JsonValue,
): { account: string; amount: string; currency: string } | undefined {
	if (typeof leg !== "object" || leg === null || Array.isArray(leg)) return undefined
	const { account, amount, currency } = leg
	if (typeof account === "string" && typeof amount === "string" && typeof currency === "string") {
		return { account, amount, currency }
	}
	return undefined
}
