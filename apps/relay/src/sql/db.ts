export type SqlValue = string | number | null | Uint8Array

/** The SQL the stores run: Bun's `bun:sqlite` and a Durable Object's `ctx.storage.sql` both provide it. */
export interface SqlDb {
	get<T>(sql: string, params?: readonly SqlValue[]): T | undefined
	all<T>(sql: string, params?: readonly SqlValue[]): T[]
	run(sql: string, params?: readonly SqlValue[]): void
}
