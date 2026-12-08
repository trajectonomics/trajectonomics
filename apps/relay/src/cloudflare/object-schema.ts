import { type DurableSql, migrateDurable } from "./sql"

/**
 * Brings an object's database to the current schema: the shared stores' migrations, then the object's own tables.
 * Every statement is `CREATE TABLE IF NOT EXISTS`, so running it again changes nothing.
 */
export function ensureObjectSchema(
	sql: DurableSql,
	transaction: <T>(fn: () => T) => T,
	tables: readonly string[],
): void {
	migrateDurable(sql, transaction)
	transaction(() => {
		for (const statement of tables) sql.exec(statement)
	})
}
