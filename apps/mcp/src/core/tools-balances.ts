import type { SpaceState } from "../sync/store"
import { toDecimal, toMinor } from "./amount"
import { type AccountView, accountsOf, type LegView } from "./records"
import { transactionsOf } from "./records-tx"
import { type Buckets, bucketOf, keyOf } from "./tools-shared"

/** Every wallet and card balance from the legs: pockets roll into their parent, transfers net out. */
export function walletBalances(state: SpaceState): unknown {
	const accounts = accountsOf(state.records)
	const buckets: Buckets = new Map()
	for (const account of accounts.values()) seedBucket(buckets, account)
	let skipped = 0
	for (const tx of transactionsOf(state.records)) {
		for (const leg of tx.legs) {
			if (!addLeg(buckets, accounts, leg)) skipped++
		}
	}
	return { balances: rowsOf(buckets, accounts), skippedLegs: skipped }
}

function seedBucket(buckets: Buckets, account: AccountView): void {
	const isWallet = account.type === "asset" || account.type === "liability"
	if (isWallet && !account.archived && account.parent === undefined) {
		const bucket = keyOf(account.id, account.currency)
		if (!buckets.has(bucket)) buckets.set(bucket, 0n)
	}
}

/** Adds one leg to its wallet bucket. False only when the amount could not be read. */
function addLeg(
	buckets: Buckets,
	accounts: ReadonlyMap<string, AccountView>,
	leg: LegView,
): boolean {
	const wallet = walletFor(accounts, leg)
	if (wallet === undefined) return true
	const minor = toMinor(leg.amount, leg.currency)
	if (minor === null) return false
	const bucket = keyOf(wallet.id, leg.currency)
	buckets.set(bucket, bucketOf(buckets, bucket) + minor)
	return true
}

function walletFor(
	accounts: ReadonlyMap<string, AccountView>,
	leg: LegView,
): AccountView | undefined {
	const account = accounts.get(leg.account)
	const wallet = account?.parent === undefined ? account : (accounts.get(account.parent) ?? account)
	if (wallet === undefined || wallet.archived) return undefined
	return wallet.type === "asset" || wallet.type === "liability" ? wallet : undefined
}

function rowsOf(buckets: Buckets, accounts: ReadonlyMap<string, AccountView>): unknown {
	return [...buckets.entries()]
		.map(([bucket, minor]) => {
			const [accountId, currency] = JSON.parse(bucket) as [string, string]
			return {
				accountId,
				name: accounts.get(accountId)?.name ?? accountId,
				currency,
				balance: toDecimal(minor, currency),
			}
		})
		.sort((a, b) => a.currency.localeCompare(b.currency) || a.name.localeCompare(b.name))
}
