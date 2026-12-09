import { type JsonValue, type RecordState, valuesOf } from "@trajectonomics/sync-core"

/** One ledger account as the tools read it: a wallet, a card, a pocket, or a spending or income category. */
export type AccountView = {
	readonly id: string
	readonly name: string
	readonly type: string
	readonly kind?: string
	readonly parent?: string
	readonly currency: string
	readonly archived: boolean
}

/** One leg: an account, a signed decimal amount string, and its currency, plus the app hints the mapper wrote. */
export type LegView = {
	readonly account: string
	readonly amount: string
	readonly currency: string
	readonly role?: string
}

const text = (value: JsonValue | undefined): string => (typeof value === "string" ? value : "")

/** The live records: a tombstone (`deleted` true) never counts. */
export function alive(records: readonly RecordState[]): readonly RecordState[] {
	return records.filter((record) => valuesOf(record)["deleted"] !== true)
}

/** The ledger accounts by id, with the name a person would recognize. */
export function accountsOf(records: readonly RecordState[]): ReadonlyMap<string, AccountView> {
	const accounts = new Map<string, AccountView>()
	for (const record of alive(records)) {
		const account = accountViewOf(record)
		if (account !== undefined) accounts.set(account.id, account)
	}
	return accounts
}

function accountViewOf(record: RecordState): AccountView | undefined {
	if (record.type !== "ledger.account") return undefined
	const values = valuesOf(record)
	const named = nameOf(values["names"])
	return {
		id: record.id,
		name: text(values["name"]) || named || record.id,
		type: text(values["type"]),
		currency: text(values["currency"]) || "THB",
		archived: values["archived"] === true,
		...(typeof values["kind"] === "string" ? { kind: values["kind"] } : {}),
		...(typeof values["parent"] === "string" ? { parent: values["parent"] } : {}),
	}
}

function nameOf(value: JsonValue | undefined): string {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return ""
	return text((value as Record<string, JsonValue>)["en"])
}

/** The wallet bucket a leg counts toward: a pocket's parent when it has one, else the leg's own account. */
export function walletOf(
	accounts: ReadonlyMap<string, AccountView>,
	leg: LegView,
): AccountView | undefined {
	const account = accounts.get(leg.account)
	if (account === undefined) return undefined
	if (account.parent === undefined) return account
	return accounts.get(account.parent) ?? account
}
