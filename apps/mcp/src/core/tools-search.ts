import type { SpaceState } from "../sync/store"
import { toDecimal, toMinor } from "./amount"
import { accountsOf, type LegView, walletOf } from "./records"
import { transactionsOf } from "./records-tx"
import { limitOf, monthOf, ToolProblem, textOf } from "./tools-shared"

export function searchTransactions(
	state: SpaceState,
	input: Readonly<Record<string, unknown>>,
): unknown {
	const accounts = accountsOf(state.records)
	const query = textOf(input["query"]).toLowerCase()
	const month = monthOf(input)
	const limit = limitOf(input)
	const matches = transactionsOf(state.records).filter((tx) => {
		if (month !== undefined && !tx.date.startsWith(month)) return false
		if (query === "") return true
		const haystack = [
			tx.memo,
			tx.payee,
			...tx.legs.map((leg) => accounts.get(leg.account)?.name ?? ""),
		]
			.join("\n")
			.toLowerCase()
		return haystack.includes(query)
	})
	return {
		transactions: matches.slice(0, limit).map((tx) => rowOf(tx, accounts)),
		total: matches.length,
	}
}

export function getTransaction(state: SpaceState, id: string): unknown {
	const accounts = accountsOf(state.records)
	const tx = transactionsOf(state.records).find((item) => item.id === id)
	if (tx === undefined) throw new ToolProblem(`no transaction with id ${id} in this space`)
	return {
		...(rowOf(tx, accounts) as Record<string, unknown>),
		legs: tx.legs.map((leg: LegView) => ({
			account: leg.account,
			name: accounts.get(leg.account)?.name ?? leg.account,
			amount: leg.amount,
			currency: leg.currency,
			...(leg.role === undefined ? {} : { role: leg.role }),
		})),
	}
}

function rowOf(
	tx: ReturnType<typeof transactionsOf>[number],
	accounts: ReturnType<typeof accountsOf>,
): unknown {
	const walletLeg = tx.legs.find((leg) => {
		const wallet = walletOf(accounts, leg)
		return wallet !== undefined && (wallet.type === "asset" || wallet.type === "liability")
	})
	const minor = walletLeg === undefined ? null : toMinor(walletLeg.amount, walletLeg.currency)
	const categories = tx.legs.flatMap((leg) => {
		const account = accounts.get(leg.account)
		return account !== undefined && (account.type === "expense" || account.type === "income")
			? [account.name]
			: []
	})
	return {
		id: tx.id,
		date: tx.date,
		time: tx.time,
		memo: tx.memo,
		payee: tx.payee,
		amount:
			minor === null || walletLeg === undefined
				? null
				: toDecimal(minor < 0n ? -minor : minor, walletLeg.currency),
		currency: walletLeg?.currency ?? null,
		wallet: walletLeg === undefined ? null : (walletOf(accounts, walletLeg)?.name ?? null),
		categories: [...new Set(categories)],
	}
}
