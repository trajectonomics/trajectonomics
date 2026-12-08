import type { Storage } from "../core/index"
import { accountStore } from "./account"
import type { SqlDb } from "./db"
import { spaceStore } from "./space"

/** The storage port over any SQL database the stores can run on: `bun:sqlite` or a Durable Object's SQL. */
export function createSqlStorage(db: SqlDb): Storage {
	return {
		space: (spaceId) => spaceStore(db, spaceId),
		account: (accountId) => accountStore(db, accountId),
		spaceIds: () =>
			db
				.all<{ space_id: string }>("SELECT space_id FROM spaces ORDER BY space_id")
				.map((row) => row.space_id),
		accountIds: () =>
			db
				.all<{ account_id: string }>(
					"SELECT account_id FROM accounts WHERE generation IS NOT NULL UNION SELECT account_id FROM memberships ORDER BY account_id",
				)
				.map((row) => row.account_id),
	}
}
