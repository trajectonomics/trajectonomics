import type { D1Database } from "@cloudflare/workers-types"
import { sha256Hex } from "../../src/store/hash"
import { INSERT_SQL, insertValues, type SeedOptions } from "./seed-row"

let counter = 0

/** Inserts one synthetic submission and returns its id. */
export async function seed(db: D1Database, options: SeedOptions = {}): Promise<string> {
	counter += 1
	const id = options.id ?? `s${counter.toString(36).padStart(21, "0")}`
	const secretHash = options.secretHash ?? (await sha256Hex(options.secret ?? "synthetic-secret"))
	await db
		.prepare(INSERT_SQL)
		.bind(...insertValues(options, id, secretHash))
		.run()
	return id
}

/** Inserts `count` synthetic submissions; `edit` may change each one's options. */
export async function seedMany(
	db: D1Database,
	count: number,
	options: SeedOptions = {},
	edit: (index: number) => Partial<SeedOptions> = () => ({}),
): Promise<string[]> {
	const ids: string[] = []
	for (let index = 0; index < count; index += 1) {
		ids.push(await seed(db, { ...options, ...edit(index) }))
	}
	return ids
}
