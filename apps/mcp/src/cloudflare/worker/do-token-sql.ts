import type { IssuedToken } from "../../sync/token-index"

/** One tokens row as SQLite returns it, snake_case columns and all. */
export type TokenRow = {
	readonly account_id?: string
	readonly token_hash?: string
	readonly issued_at?: number
	readonly expires_at?: number
	readonly revoked_at?: number | null
	readonly last_used_at?: number | null
	readonly kind?: string
	readonly at?: number
}

/** The issued-token tables beside the grants, in the token object's own SQLite storage. */
export function ensureTokenTables(sql: SqlStorage): void {
	sql.exec(
		"create table if not exists tokens (token_hash text primary key, account_id text not null, issued_at integer not null, expires_at integer not null, revoked_at integer, last_used_at integer);" +
			"create table if not exists token_events (id integer primary key autoincrement, account_id text not null, kind text not null, at integer not null)",
	)
}

/** A tokens row as the index keeps it. */
export function issuedOfRow(row: TokenRow): IssuedToken {
	return {
		accountId: row.account_id ?? "",
		tokenHash: row.token_hash ?? "",
		issuedAt: row.issued_at ?? 0,
		expiresAt: row.expires_at ?? 0,
		revokedAt: row.revoked_at ?? null,
		lastUsedAt: row.last_used_at ?? null,
	}
}
