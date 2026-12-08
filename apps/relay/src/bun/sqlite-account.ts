import type { Database, SQLQueryBindings } from "bun:sqlite"
import type { Role, SignedKeyBundle } from "@trajectonomics/sync-core"
import type { AccountRecord, AccountStore, Hex } from "../core/index"

type AccountRow = {
	readonly generation: string
	readonly bundle: string | null
	readonly keys_held: number
}

/** One account's generation, key bundle, restore hold and space list. */
export function accountStore(db: Database, accountId: string): AccountStore {
	return {
		get(): AccountRecord | undefined {
			const row = db
				.query<AccountRow, SQLQueryBindings[]>(
					"SELECT generation, bundle, keys_held FROM accounts WHERE account_id = ? AND generation IS NOT NULL",
				)
				.get(accountId)
			if (row === null) return undefined
			const bundle = row.bundle === null ? null : (JSON.parse(row.bundle) as SignedKeyBundle)
			return { generation: row.generation, bundle, keys_held: row.keys_held === 1 }
		},
		putBundle(bundle: SignedKeyBundle, generationIfNew: Hex) {
			db.run(
				`INSERT INTO accounts (account_id, generation, bundle, keys_held) VALUES (?, ?, ?, 0)
				ON CONFLICT (account_id) DO UPDATE SET generation = COALESCE(accounts.generation, excluded.generation),
					bundle = excluded.bundle, keys_held = 0`,
				[accountId, generationIfNew, JSON.stringify(bundle)],
			)
		},
		restored(generation: Hex) {
			db.run(
				"UPDATE accounts SET generation = ?, keys_held = (bundle IS NOT NULL) WHERE account_id = ? AND generation IS NOT NULL",
				[generation, accountId],
			)
		},
		spaces: () =>
			db
				.query<{ space_id: string; role: Role }, SQLQueryBindings[]>(
					"SELECT space_id, role FROM memberships WHERE account_id = ? ORDER BY space_id",
				)
				.all(accountId),
		setMembership(spaceId: Hex, role: Role | null) {
			if (role === null) {
				db.run("DELETE FROM memberships WHERE account_id = ? AND space_id = ?", [
					accountId,
					spaceId,
				])
				return
			}
			db.run(
				`INSERT INTO memberships (account_id, space_id, role) VALUES (?, ?, ?)
				ON CONFLICT (account_id, space_id) DO UPDATE SET role = excluded.role`,
				[accountId, spaceId, role],
			)
		},
	}
}
