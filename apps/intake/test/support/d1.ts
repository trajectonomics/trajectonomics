import type { SQLQueryBindings } from "bun:sqlite"
import { Database } from "bun:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { D1Database } from "@cloudflare/workers-types"

export class Statement {
	constructor(
		private readonly database: Database,
		private readonly owner: TestD1,
		readonly sql: string,
		readonly values: readonly unknown[] = [],
	) {}

	bind(...values: unknown[]): Statement {
		return new Statement(this.database, this.owner, this.sql, values)
	}

	async first<T>(): Promise<T | null> {
		this.owner.call()
		return (this.database.prepare(this.sql).get(...(this.values as SQLQueryBindings[])) ??
			null) as T | null
	}

	async all<T>(): Promise<{ results: T[] }> {
		this.owner.call()
		return {
			results: this.database.prepare(this.sql).all(...(this.values as SQLQueryBindings[])) as T[],
		}
	}

	async run(): Promise<unknown> {
		this.owner.call()
		const outcome = this.execute()
		return { results: outcome.results, meta: { changes: outcome.changes } }
	}

	/** A select returns its rows; any other statement returns how many rows it changed, as D1 does. */
	execute(): { results: unknown[]; changes: number } {
		const statement = this.database.prepare(this.sql)
		const values = this.values as SQLQueryBindings[]
		if (/^\s*select/i.test(this.sql)) {
			return { results: statement.all(...values) as unknown[], changes: 0 }
		}
		return { results: [], changes: statement.run(...values).changes }
	}
}

class TestD1 {
	calls = 0
	batches: Statement[][] = []
	maxCalls: number | undefined

	constructor(private readonly database: Database) {}

	call(): void {
		this.calls += 1
		if (this.maxCalls !== undefined && this.calls > this.maxCalls) {
			throw new Error(`D1 call budget of ${this.maxCalls} exceeded`)
		}
	}

	prepare(sql: string): Statement {
		return new Statement(this.database, this, sql)
	}

	async batch(statements: Statement[]): Promise<unknown[]> {
		this.call()
		this.batches.push(statements)
		const run = this.database.transaction(() =>
			statements.map((statement) => {
				const outcome = statement.execute()
				return { results: outcome.results, meta: { changes: outcome.changes } }
			}),
		)
		return run()
	}
}

export type TestDb = {
	database: Database
	db: D1Database
	calls: () => number
	batches: () => Statement[][]
}

/** Applies the real migrations, in order, to an in-memory SQLite database behind D1's methods. */
export function testDb(options: { maxCalls?: number } = {}): TestDb {
	const database = new Database(":memory:")
	database.exec("PRAGMA foreign_keys = ON")
	const migrations = join(import.meta.dir, "../../migrations")
	for (const file of readdirSync(migrations)
		.filter((name) => name.endsWith(".sql"))
		.sort()) {
		database.exec(readFileSync(join(migrations, file), "utf8"))
	}
	const d1 = new TestD1(database)
	d1.maxCalls = options.maxCalls
	return {
		database,
		db: d1 as unknown as D1Database,
		calls: () => d1.calls,
		batches: () => d1.batches,
	}
}
