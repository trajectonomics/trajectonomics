import type { AccountIndex, Check, Emit, Path } from "./codes"
import { balanceRef } from "./refs"
import { amount, safeInt } from "./scalars"
import { anyVersion, checkShape, checkUnique, isRecord, list, opt, req } from "./shape"

/** An asset may open overdrawn. A liability keeps the non-negative amount (ADR 0035). */
function openingAmount(accounts: AccountIndex | undefined, account: unknown): Check {
	const overdraft = typeof account === "string" && accounts?.get(account) === "asset"
	return overdraft ? safeInt : amount
}

export function checkBaseline(
	value: unknown,
	path: Path,
	accounts: AccountIndex | undefined,
	emit: Emit,
): void {
	const balance: Check = (item, at, e) => {
		const account = isRecord(item) ? item["account"] : undefined
		checkShape(
			item,
			at,
			{
				account: req(balanceRef(accounts)),
				amount: req(openingAmount(accounts, account)),
				basis: opt(amount),
			},
			e,
		)
	}
	const shape = { schemaVersion: req(anyVersion), balances: req(list(balance)) }
	const baseline = checkShape(value, path, shape, emit)
	checkUnique(baseline?.["balances"], [...path, "balances"], "account", emit)
}
