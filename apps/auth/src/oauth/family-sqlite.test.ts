/**
 * The two statements `family.ts` issues, run unchanged against `bun:sqlite` with every committed
 * migration applied. `fake-consent-database.ts` filters rows itself, so it stayed green while the
 * SQL lost a filter or named a column that does not exist; this test fails on that. The rows cover
 * both other owners of the family: another user of the same client, and the same user of another
 * client, each with both token kinds.
 */
import type { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { deleteTokenFamily, snapshotTokenFamily } from "./family"
import { migratedSqlite, sqliteD1 } from "./sqlite-d1"

const OWNER = "user-owner"
const OTHER_USER = "user-other"
const CLIENT = "traj-data-collector"
const OTHER_CLIENT = "openjot"
const NOW = "2026-12-04T00:00:00.000Z"

function insertUser(database: Database, id: string): void {
	database
		.query(
			'insert into "user" ("id","name","email","emailVerified","createdAt","updatedAt") values (?,?,?,?,?,?)',
		)
		.run(id, id, `${id}@example.test`, 1, NOW, NOW)
}

/** One row in `oauthAccessToken` or `oauthRefreshToken`, with the columns those tables require. */
function insertToken(
	database: Database,
	table: "oauthAccessToken" | "oauthRefreshToken",
	row: { id: string; clientId: string; userId: string },
): void {
	database
		.query(
			`insert into "${table}" ("id","token","clientId","userId","expiresAt","createdAt","scopes") values (?,?,?,?,?,?,?)`,
		)
		.run(row.id, `token-${row.id}`, row.clientId, row.userId, NOW, NOW, '["openid"]')
}

/** Every token id, access first, so a missing or extra row shows in one comparison. */
function tokenIds(database: Database): string[] {
	const rows = [
		...database.query('select "id" from "oauthAccessToken" order by "id"').all(),
		...database.query('select "id" from "oauthRefreshToken" order by "id"').all(),
	] as { id: string }[]
	return rows.map((row) => row.id)
}

describe("the token family SQL on the committed migrations", () => {
	it("snapshots and deletes only the owner's family for one client", async () => {
		const database = migratedSqlite()
		insertUser(database, OWNER)
		insertUser(database, OTHER_USER)
		for (const userId of [OWNER, OTHER_USER])
			insertToken(database, "oauthAccessToken", {
				id: `access-${userId}`,
				clientId: CLIENT,
				userId,
			})
		for (const userId of [OWNER, OTHER_USER])
			insertToken(database, "oauthRefreshToken", {
				id: `refresh-${userId}`,
				clientId: CLIENT,
				userId,
			})
		insertToken(database, "oauthAccessToken", {
			id: "access-other-client",
			clientId: OTHER_CLIENT,
			userId: OWNER,
		})
		insertToken(database, "oauthRefreshToken", {
			id: "refresh-other-client",
			clientId: OTHER_CLIENT,
			userId: OWNER,
		})
		expect(tokenIds(database)).toHaveLength(6)

		const db = sqliteD1(database)
		const ids = await snapshotTokenFamily(db, { userId: OWNER, clientId: CLIENT })
		// Both halves filter on the client and on the user, and both read the `id` column.
		expect(ids).toEqual({
			accessTokenIds: [`access-${OWNER}`],
			refreshTokenIds: [`refresh-${OWNER}`],
		})

		await deleteTokenFamily(db, ids)
		expect(tokenIds(database)).toEqual([
			"access-other-client",
			`access-${OTHER_USER}`,
			"refresh-other-client",
			`refresh-${OTHER_USER}`,
		])
	})
})
