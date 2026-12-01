/** A Snapshot for step Have & owe's tests: the setup plan a body states, the ledger's Accounts, and the CLI's total. */
import type { AccountList, NetWorth, Snapshot } from "../../contract"
import type { SetupEdit } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import { planLedger } from "./route-fixtures.test-support"

/** One open Account the ledger holds, and the amount the net worth read states for it. */
export interface HaveAccount {
	readonly id: string
	readonly name: string
	readonly type: "asset" | "liability"
	readonly amount: string
	/** A closed Account still holds its name, so a new one may not repeat it. */
	readonly archived?: boolean
}

/** One account as `account list` states it, open unless it says archived. */
function ledgerAccount(one: HaveAccount): AccountList["accounts"][number] {
	return {
		id: one.id,
		name: one.name,
		type: one.type,
		currency: "THB",
		parentId: null,
		archivedAt: one.archived === true ? "2026-11-30T00:00:00.000Z" : null,
		version: 1,
		createdAt: "2026-11-30T00:00:00.000Z",
		updatedAt: "2026-11-30T00:00:00.000Z",
	}
}

/** The Flows the body's incomes and costs make, so the step reads its answers back. */
function flowsOf(body: SetupEdit) {
	return [
		...body.incomes.map((income) => ({
			id: income.id,
			kind: "income" as const,
			displayLabel: income.label,
			amount: income.amount,
			frequency: income.frequency,
			start: body.asOf,
			earned: income.earned,
		})),
		...body.costs.map((cost) => ({
			id: cost.id,
			kind: "expense" as const,
			displayLabel: cost.label,
			amount: cost.amount,
			frequency: cost.frequency,
			start: body.asOf,
		})),
	]
}

/** The net worth read: one row per Account, a liability's amount stated negative, and the CLI's THB total. */
function netWorthOf(accounts: readonly HaveAccount[], total: string, asOf: string): NetWorth {
	return {
		asOf,
		firstTransactionDate: null,
		noTransactionsBefore: true,
		rows: accounts.map((one) => ({
			account: { id: one.id, name: one.name },
			type: one.type,
			amount: one.type === "liability" ? `-${one.amount}` : one.amount,
			currency: "THB",
		})),
		totals: [{ currency: "THB", amount: total }],
	}
}

/** The hashes a Snapshot's plan states, for a test that needs a re-read to have moved on. */
export interface HaveHashes {
	readonly contentHash: string
	readonly householdHash: string
}

const HASHES: HaveHashes = {
	contentHash: `jcs1:sha256:${"a".repeat(64)}`,
	householdHash: `jcs1:sha256:${"b".repeat(64)}`,
}

/** A Snapshot whose "My plan" holds the answers, whose ledger holds the Accounts, and whose net worth totals `total`. */
export function haveSnapshot(
	body: SetupEdit,
	accounts: readonly HaveAccount[],
	total: string,
	hashes: HaveHashes = HASHES,
): Snapshot {
	const base = planLedger({
		accounts: accounts.map(ledgerAccount),
		parts: {
			household: setupHousehold(body),
			flows: flowsOf(body),
			contentHash: hashes.contentHash,
			householdHash: hashes.householdHash,
		},
	})
	return {
		...base,
		reads: {
			...base.reads,
			netWorth: {
				argv: ["report", "networth", "--json"],
				ok: true,
				data: netWorthOf(accounts, total, body.asOf),
			},
		},
	}
}
