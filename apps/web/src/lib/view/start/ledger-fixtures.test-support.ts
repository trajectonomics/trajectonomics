import type { AccountList, NetWorth, Snapshot } from "../../contract"

type Account = AccountList["accounts"][number]

/** One account as `account list` states it, open and at THB. */
export function account(id: string, name: string, type: Account["type"]): Account {
	return {
		id,
		name,
		type,
		currency: "THB",
		parentId: null,
		archivedAt: null,
		version: 1,
		createdAt: "2026-11-30T00:00:00.000Z",
		updatedAt: "2026-11-30T00:00:00.000Z",
	}
}

/** A net worth read of a ledger with no open account: no rows and no totals. */
export const BLANK_NET_WORTH: NetWorth = {
	asOf: "2026-11-30",
	firstTransactionDate: null,
	noTransactionsBefore: true,
	rows: [],
	totals: [],
}

/** The Snapshot with the accounts, plans and net worth given; every other read stays the no-ledger one's. */
export function withLedger(
	snapshot: Snapshot,
	accounts: Account[],
	scenarios: string[],
	netWorth: NetWorth,
): Snapshot {
	return {
		...snapshot,
		reads: {
			...snapshot.reads,
			accounts: { argv: ["account", "list", "--json"], ok: true, data: { accounts } },
			scenarios: {
				argv: ["scenario", "list", "--json"],
				ok: true,
				data: {
					scenarios: scenarios.map((name) => ({
						id: `id-${name}`,
						name,
						contentHash: "hash",
						forkedFrom: null,
						version: 1,
						createdAt: "2026-11-30T00:00:00.000Z",
						updatedAt: "2026-11-30T00:00:00.000Z",
					})),
				},
			},
			netWorth: { argv: ["report", "networth", "--json"], ok: true, data: netWorth },
		},
	}
}
