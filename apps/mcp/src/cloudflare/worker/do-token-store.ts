import {
	freshIssued,
	type IssuedToken,
	type TokenEvent,
	type TokenIndex,
} from "../../sync/token-index"
import { issuedOfRow, type TokenRow as Row } from "./do-token-sql"

export { ensureTokenTables } from "./do-token-sql"

/** The hosted token index: one object's SQLite rows, hashes only, and the issuance events. */
export class DoTokenStore implements TokenIndex {
	readonly #sql: SqlStorage

	constructor(sql: SqlStorage) {
		this.#sql = sql
	}

	registerIssued(input: Parameters<TokenIndex["registerIssued"]>[0]): Promise<void> {
		if (this.#revokeActive(input.accountId, input.issuedAt))
			this.#addEvent(input.accountId, "revoked", input.issuedAt)
		const row = freshIssued(input)
		this.#sql.exec(
			"insert into tokens (token_hash, account_id, issued_at, expires_at, revoked_at, last_used_at) values (?, ?, ?, ?, null, null)",
			row.tokenHash,
			row.accountId,
			row.issuedAt,
			row.expiresAt,
		)
		this.#addEvent(input.accountId, "issued", input.issuedAt)
		return Promise.resolve()
	}

	revokeIssued(accountId: string, at: number): Promise<boolean> {
		if (!this.#revokeActive(accountId, at)) return Promise.resolve(false)
		this.#addEvent(accountId, "revoked", at)
		return Promise.resolve(true)
	}

	activeByHash(tokenHash: string, now: number): Promise<IssuedToken | undefined> {
		const rows = [
			...this.#sql.exec<Row>(
				"select account_id, token_hash, issued_at, expires_at, revoked_at, last_used_at from tokens where token_hash = ? and revoked_at is null and expires_at > ?",
				tokenHash,
				now,
			),
		]
		const row = rows[0]
		return Promise.resolve(row === undefined ? undefined : issuedOfRow(row))
	}

	touchHash(tokenHash: string, at: number): Promise<void> {
		this.#sql.exec("update tokens set last_used_at = ? where token_hash = ?", at, tokenHash)
		return Promise.resolve()
	}

	issuedOf(accountId: string): Promise<readonly IssuedToken[]> {
		const rows = [
			...this.#sql.exec<Row>(
				"select account_id, token_hash, issued_at, expires_at, revoked_at, last_used_at from tokens where account_id = ? order by issued_at desc, token_hash desc",
				accountId,
			),
		]
		return Promise.resolve(rows.map(issuedOfRow))
	}

	eventsOf(accountId: string): Promise<readonly TokenEvent[]> {
		const rows = [
			...this.#sql.exec<Row>(
				"select kind, at from token_events where account_id = ? order by id asc",
				accountId,
			),
		]
		return Promise.resolve(
			rows.map((row) => ({ kind: row.kind === "revoked" ? "revoked" : "issued", at: row.at ?? 0 })),
		)
	}

	#revokeActive(accountId: string, at: number): boolean {
		const live = [
			...this.#sql.exec<Row>(
				"select token_hash from tokens where account_id = ? and revoked_at is null and expires_at > ?",
				accountId,
				at,
			),
		]
		if (live.length === 0) return false
		this.#sql.exec(
			"update tokens set revoked_at = ? where account_id = ? and revoked_at is null and expires_at > ?",
			at,
			accountId,
			at,
		)
		return true
	}

	#addEvent(accountId: string, kind: TokenEvent["kind"], at: number): void {
		this.#sql.exec(
			"insert into token_events (account_id, kind, at) values (?, ?, ?)",
			accountId,
			kind,
			at,
		)
	}
}
