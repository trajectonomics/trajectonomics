import type { SpaceState } from "../sync/store"
import { alive } from "./records"
import { walletBalances } from "./tools-balances"
import { categoryTotals, monthlyTotals } from "./tools-categories"
import { getTransaction, searchTransactions } from "./tools-search"
import { argsOf, idOf, monthOf, one, ToolProblem } from "./tools-shared"

/** Runs one tool over the synced spaces the handler picked. `spaces` holds one state, except for the spaces tool. */
export function dispatchTool(name: string, args: unknown, spaces: readonly SpaceState[]): unknown {
	const input = argsOf(args)
	switch (name) {
		case "spaces":
			return spacesResult(spaces)
		case "wallet_balances":
			return walletBalances(one(spaces))
		case "spending_by_category":
			return categoryTotals(one(spaces), monthOf(input))
		case "monthly_totals":
			return monthlyTotals(one(spaces))
		case "search_transactions":
			return searchTransactions(one(spaces), input)
		case "get_transaction":
			return getTransaction(one(spaces), idOf(input))
		default:
			throw new ToolProblem(`unknown tool: ${name}`)
	}
}

function spacesResult(spaces: readonly SpaceState[]): unknown {
	return {
		spaces: spaces.map((state) => ({
			spaceId: state.spaceId,
			epoch: state.log?.epoch ?? 0,
			members: state.log?.members.length ?? 0,
			waitingForApproval: state.log !== null && !state.wasMember,
			revoked: state.revoked,
			records: alive(state.records).length,
			syncedAt: state.syncedAt === 0 ? null : new Date(state.syncedAt).toISOString(),
			problems: state.problems.slice(-3),
		})),
	}
}
