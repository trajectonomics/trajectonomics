import { systemRandom } from "./core/random"
import type { OwnerSpace } from "./sync/test-owner"
import { makeChange } from "./sync/test-owner-change"
import { changeToWire, envelopeToWire, field } from "./sync/test-owner-wire"

export async function seedSpace(
	space: OwnerSpace,
	call: (method: string, path: string, body?: unknown) => Promise<void>,
): Promise<void> {
	await call("POST", "/v1/spaces", {
		entry: space.genesis,
		envelopes: space.genesisEnvelopes.map(envelopeToWire),
	})
	await push(space, call, "ledger.account", "wallet-1", {
		name: field("Kasikorn", 1000),
		type: field("asset", 1000),
		kind: field("bank", 1000),
		currency: field("THB", 1000),
		archived: field(false, 1000),
		deleted: field(false, 1000),
	})
	await push(space, call, "ledger.account", "cat-food", {
		name: field("Food", 1000),
		type: field("expense", 1000),
		currency: field("THB", 1000),
		archived: field(false, 1000),
		deleted: field(false, 1000),
	})
	await push(space, call, "ledger.account", "cat-salary", {
		name: field("Salary", 1000),
		type: field("income", 1000),
		currency: field("THB", 1000),
		archived: field(false, 1000),
		deleted: field(false, 1000),
	})
	await push(
		space,
		call,
		"ledger.transaction",
		"tx-salary",
		txFields("2026-12-01", "Salary", "5000.00", 2000, "cat-salary", "-5000.00"),
	)
	await push(
		space,
		call,
		"ledger.transaction",
		"tx-groceries",
		txFields("2026-12-02", "Groceries", "-150.00", 2001),
	)
}

export function txFields(
	date: string,
	memo: string,
	walletAmount: string,
	ms: number,
	category = "cat-food",
	categoryAmount = "150.00",
): Record<string, unknown> {
	return {
		date: field(date, ms),
		time: field("12:00", ms),
		memo: field(memo, ms),
		payee: field(memo, ms),
		deleted: field(false, ms),
		legs: field(
			[
				{ account: "wallet-1", amount: walletAmount, currency: "THB", "openjot.role": "wallet" },
				{ account: category, amount: categoryAmount, currency: "THB", "openjot.role": "main" },
			],
			ms,
		),
	}
}

export async function push(
	space: OwnerSpace,
	call: (method: string, path: string, body?: unknown) => Promise<void>,
	type: string,
	id: string,
	fields: Record<string, unknown>,
): Promise<void> {
	const change = makeChange(space, systemRandom, type, id, fields)
	await call("POST", `/v1/spaces/${space.spaceId}/push`, { changes: [changeToWire(change)] })
}
