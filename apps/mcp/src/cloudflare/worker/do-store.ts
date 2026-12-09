import type { McpStore, SpaceState } from "../../sync/store"

type Row = { readonly space_id?: string; readonly state?: string }

/** The hosted store: grants and cached space states in one account object's SQLite storage. */
export class DoStore implements McpStore {
	readonly #sql: SqlStorage
	readonly #envGrants: ReadonlyMap<string, readonly string[]>

	constructor(sql: SqlStorage, envGrants: ReadonlyMap<string, readonly string[]>) {
		this.#sql = sql
		this.#envGrants = envGrants
	}

	grantsOf(accountId: string): Promise<readonly string[]> {
		const stored = [
			...this.#sql.exec<Row>("select space_id from grants where account_id = ?", accountId),
		]
		const spaces = new Set([
			...(this.#envGrants.get(accountId) ?? []),
			...stored.map((row) => row.space_id ?? ""),
		])
		spaces.delete("")
		return Promise.resolve([...spaces].sort())
	}

	addGrant(accountId: string, spaceId: string): Promise<void> {
		this.#sql.exec(
			"insert or ignore into grants (account_id, space_id) values (?, ?)",
			accountId,
			spaceId,
		)
		return Promise.resolve()
	}

	loadSpace(accountId: string, spaceId: string): Promise<SpaceState | undefined> {
		const rows = [
			...this.#sql.exec<Row>(
				"select state from spaces where account_id = ? and space_id = ?",
				accountId,
				spaceId,
			),
		]
		const state = rows[0]?.state
		return Promise.resolve(state === undefined ? undefined : (JSON.parse(state) as SpaceState))
	}

	saveSpace(accountId: string, spaceId: string, state: SpaceState): Promise<void> {
		this.#sql.exec(
			"insert into spaces (account_id, space_id, state) values (?, ?, ?) on conflict (account_id, space_id) do update set state = excluded.state",
			accountId,
			spaceId,
			JSON.stringify(state),
		)
		return Promise.resolve()
	}
}
