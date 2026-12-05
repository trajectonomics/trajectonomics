/**
 * Rows the account API tests write straight into the in-memory database. The endpoints' rule is
 * what these rows mean, not how the library would have written them; dates are ISO text, which is
 * also how the D1 adapter stores and reads them back.
 */
import type { Database } from "bun:sqlite"
import { ACCOUNT_AUDIENCE } from "../core/resources"

export const DAY = 86_400_000
export const NOW = Date.now()
export const LATER = new Date(NOW + 7 * DAY)
export const RECENT_CONSENT = new Date(NOW - 10 * DAY)

function run(database: Database, sql: string, values: Array<string | number | null>): void {
	database.query(sql).run(...values)
}

export function insertUser(database: Database, id: string): void {
	const now = new Date(NOW).toISOString()
	run(
		database,
		'insert into "user" ("id","name","email","emailVerified","image","createdAt","updatedAt") values (?,?,?,?,?,?,?)',
		[id, "Test Person", `${id}@example.test`, 1, null, now, now],
	)
}

export type RefreshRow = {
	id: string
	userId: string
	clientId?: string
	authorizationCodeId: string | null
	expiresAt?: Date
	revoked?: Date | null
}

export function insertRefreshToken(database: Database, row: RefreshRow): void {
	run(
		database,
		'insert into "oauthRefreshToken" ("id","token","clientId","userId","authorizationCodeId","resources","expiresAt","createdAt","revoked","scopes") values (?,?,?,?,?,?,?,?,?,?)',
		[
			row.id,
			`refresh-token-${row.id}`,
			row.clientId ?? "openjot",
			row.userId,
			row.authorizationCodeId,
			JSON.stringify([ACCOUNT_AUDIENCE]),
			(row.expiresAt ?? LATER).toISOString(),
			new Date(NOW).toISOString(),
			row.revoked === undefined || row.revoked === null ? null : row.revoked.toISOString(),
			JSON.stringify(["openid", "profile", "offline_access"]),
		],
	)
}

export function insertConsent(
	database: Database,
	row: { id: string; userId: string; clientId?: string; createdAt?: Date },
): void {
	const createdAt = (row.createdAt ?? RECENT_CONSENT).toISOString()
	run(
		database,
		'insert into "oauthConsent" ("id","clientId","userId","referenceId","resources","requestedUserInfoClaims","scopes","createdAt","updatedAt") values (?,?,?,?,?,?,?,?,?)',
		[
			row.id,
			row.clientId ?? "openjot",
			row.userId,
			null,
			JSON.stringify([ACCOUNT_AUDIENCE]),
			null,
			JSON.stringify(["openid", "profile", "offline_access"]),
			createdAt,
			createdAt,
		],
	)
}
