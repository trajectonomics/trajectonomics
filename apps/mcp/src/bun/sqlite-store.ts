import { Database } from "bun:sqlite"
import { chmodSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import type { McpStore, SpaceState } from "../sync/store"
import type { IssuedToken, TokenEvent, TokenIndex } from "../sync/token-index"
import {
	activeByHash,
	ensureTokenTables,
	eventsOf,
	issuedOf,
	registerIssued,
	revokeIssued,
	touchHash,
} from "./sqlite-tokens"

/** The self-hosted store: grants, cached space states and issued tokens in one SQLite file. */
export class SqliteStore implements McpStore, TokenIndex {
	readonly #db: Database
	readonly #envGrants: ReadonlyMap<string, readonly string[]>

	constructor(dataDir: string, envGrants: ReadonlyMap<string, readonly string[]>) {
		mkdirSync(dataDir, { recursive: true, mode: 0o700 })
		this.#envGrants = envGrants
		const path = join(dataDir, "mcp.sqlite")
		this.#db = new Database(path, { create: true })
		chmodSync(path, 0o600)
		this.#db.exec(
			"create table if not exists grants (account_id text not null, space_id text not null, primary key (account_id, space_id));" +
				"create table if not exists spaces (account_id text not null, space_id text not null, state text not null, primary key (account_id, space_id))",
		)
		ensureTokenTables(this.#db)
	}

	registerIssued(input: Parameters<TokenIndex["registerIssued"]>[0]): Promise<void> {
		registerIssued(this.#db, input)
		return Promise.resolve()
	}

	revokeIssued(accountId: string, at: number): Promise<boolean> {
		return Promise.resolve(revokeIssued(this.#db, accountId, at))
	}

	activeByHash(tokenHash: string, now: number): Promise<IssuedToken | undefined> {
		return Promise.resolve(activeByHash(this.#db, tokenHash, now))
	}

	touchHash(tokenHash: string, at: number): Promise<void> {
		touchHash(this.#db, tokenHash, at)
		return Promise.resolve()
	}

	issuedOf(accountId: string): Promise<readonly IssuedToken[]> {
		return Promise.resolve(issuedOf(this.#db, accountId))
	}

	eventsOf(accountId: string): Promise<readonly TokenEvent[]> {
		return Promise.resolve(eventsOf(this.#db, accountId))
	}

	grantsOf(accountId: string): Promise<readonly string[]> {
		const stored = this.#db
			.query("select space_id from grants where account_id = ?")
			.all(accountId) as { space_id: string }[]
		const spaces = new Set([
			...(this.#envGrants.get(accountId) ?? []),
			...stored.map((row) => row.space_id),
		])
		return Promise.resolve([...spaces].sort())
	}

	addGrant(accountId: string, spaceId: string): Promise<void> {
		this.#db
			.query("insert or ignore into grants (account_id, space_id) values (?, ?)")
			.run(accountId, spaceId)
		return Promise.resolve()
	}

	loadSpace(accountId: string, spaceId: string): Promise<SpaceState | undefined> {
		const row = this.#db
			.query("select state from spaces where account_id = ? and space_id = ?")
			.get(accountId, spaceId) as { state: string } | null
		return Promise.resolve(row === null ? undefined : (JSON.parse(row.state) as SpaceState))
	}

	saveSpace(accountId: string, spaceId: string, state: SpaceState): Promise<void> {
		this.#db
			.query(
				"insert into spaces (account_id, space_id, state) values (?, ?, ?) on conflict (account_id, space_id) do update set state = excluded.state",
			)
			.run(accountId, spaceId, JSON.stringify(state))
		return Promise.resolve()
	}
}
