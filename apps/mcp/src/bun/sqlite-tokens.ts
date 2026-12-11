import type { Database } from "bun:sqlite"
import {
	freshIssued,
	type IssuedToken,
	type TokenEvent,
	type TokenIndex,
} from "../sync/token-index"

type Row = {
	readonly account_id: string
	readonly token_hash: string
	readonly issued_at: number
	readonly expires_at: number
	readonly revoked_at: number | null
	readonly last_used_at: number | null
}

type RegisterInput = Parameters<TokenIndex["registerIssued"]>[0]

/** The issued-token tables beside the grants: hashes only, and the issuance events per account. */
export function ensureTokenTables(db: Database): void {
	db.exec(
		"create table if not exists tokens (token_hash text primary key, account_id text not null, issued_at integer not null, expires_at integer not null, revoked_at integer, last_used_at integer);" +
			"create table if not exists token_events (id integer primary key autoincrement, account_id text not null, kind text not null, at integer not null)",
	)
}

export function registerIssued(db: Database, input: RegisterInput): void {
	if (revokeActive(db, input.accountId, input.issuedAt))
		addEvent(db, input.accountId, "revoked", input.issuedAt)
	const row = freshIssued(input)
	db.query(
		"insert into tokens (token_hash, account_id, issued_at, expires_at, revoked_at, last_used_at) values (?, ?, ?, ?, null, null)",
	).run(row.tokenHash, row.accountId, row.issuedAt, row.expiresAt)
	addEvent(db, input.accountId, "issued", input.issuedAt)
}

export function revokeIssued(db: Database, accountId: string, at: number): boolean {
	if (!revokeActive(db, accountId, at)) return false
	addEvent(db, accountId, "revoked", at)
	return true
}

export function activeByHash(
	db: Database,
	tokenHash: string,
	now: number,
): IssuedToken | undefined {
	const row = db
		.query(
			"select account_id, token_hash, issued_at, expires_at, revoked_at, last_used_at from tokens where token_hash = ? and revoked_at is null and expires_at > ?",
		)
		.get(tokenHash, now) as Row | null
	return row === null ? undefined : issuedOfRow(row)
}

export function touchHash(db: Database, tokenHash: string, at: number): void {
	db.query("update tokens set last_used_at = ? where token_hash = ?").run(at, tokenHash)
}

export function issuedOf(db: Database, accountId: string): readonly IssuedToken[] {
	const rows = db
		.query(
			"select account_id, token_hash, issued_at, expires_at, revoked_at, last_used_at from tokens where account_id = ? order by issued_at desc, token_hash desc",
		)
		.all(accountId) as Row[]
	return rows.map(issuedOfRow)
}

export function eventsOf(db: Database, accountId: string): readonly TokenEvent[] {
	const rows = db
		.query("select kind, at from token_events where account_id = ? order by id asc")
		.all(accountId) as { kind: string; at: number }[]
	return rows.map((row) => ({ kind: row.kind === "revoked" ? "revoked" : "issued", at: row.at }))
}

function revokeActive(db: Database, accountId: string, at: number): boolean {
	const result = db
		.query(
			"update tokens set revoked_at = ? where account_id = ? and revoked_at is null and expires_at > ?",
		)
		.run(at, accountId, at)
	return result.changes > 0
}

function addEvent(db: Database, accountId: string, kind: TokenEvent["kind"], at: number): void {
	db.query("insert into token_events (account_id, kind, at) values (?, ?, ?)").run(
		accountId,
		kind,
		at,
	)
}

function issuedOfRow(row: Row): IssuedToken {
	return {
		accountId: row.account_id,
		tokenHash: row.token_hash,
		issuedAt: row.issued_at,
		expiresAt: row.expires_at,
		revokedAt: row.revoked_at,
		lastUsedAt: row.last_used_at,
	}
}
