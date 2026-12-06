/**
 * A real Better Auth instance over an in-memory SQLite database, for tests that must drive the
 * library itself rather than one pure rule. Every committed migration is applied first, so the
 * seeded first-party clients and resources are the ones the Worker would read in production.
 */
import { Database } from "bun:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { type Auth, createAuth } from "../auth"
import type { Env } from "../env"

const MIGRATIONS = new URL("../../migrations/", import.meta.url)

export const TEST_BASE_URL = "https://platform.trajectonomics.com"

/** The host the platform lived on before the move; a token minted there is still accepted. */
export const TEST_LEGACY_BASE_URL = "https://auth.trajectonomics.com"

export type TestAuth = {
	readonly auth: Auth
	readonly database: Database
	readonly env: Env
}

/** A fresh database with `0001` to the newest migration applied in file order. */
export function migratedDatabase(): Database {
	const database = new Database(":memory:")
	const files = readdirSync(MIGRATIONS, { encoding: "utf8" })
		.filter((file) => file.endsWith(".sql"))
		.sort()
	for (const file of files) database.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"))
	return database
}

/** One auth instance and the environment it was built from. */
export function testAuth(overrides: Partial<Env> = {}): TestAuth {
	const database = migratedDatabase()
	const env: Env = {
		DB: database as unknown as Env["DB"],
		ASSETS: {} as Env["ASSETS"],
		BETTER_AUTH_SECRET: "synthetic-secret-at-least-32-characters-long",
		BETTER_AUTH_URL: TEST_BASE_URL,
		ENVIRONMENT: "production",
		...overrides,
	}
	return { auth: createAuth({ env }), database, env }
}

/** A POST a browser makes to the auth API on its own origin. */
export function postJson(path: string, body: unknown): Request {
	return new Request(`${TEST_BASE_URL}/api/auth${path}`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			origin: TEST_BASE_URL,
			"cf-connecting-ip": "127.0.0.1",
		},
		body: JSON.stringify(body),
	})
}
