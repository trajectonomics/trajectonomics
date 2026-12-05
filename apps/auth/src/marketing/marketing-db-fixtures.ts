/** The D1 rows and environment the marketing endpoint tests share. */
import type { Database } from "bun:sqlite"
import type { SendEmail } from "@cloudflare/workers-types"
import type { Env } from "../env"
import { sqliteD1 } from "../oauth/sqlite-d1"
import { BASE_URL, NOW, POSTAL, SEND_SECRET, UNSUBSCRIBE_SECRET } from "./marketing-constants"

export function env(
	database: Database,
	overrides: Partial<Env> & { readonly email?: SendEmail } = {},
): Env {
	const { email, ...rest } = overrides
	return {
		DB: sqliteD1(database),
		ASSETS: {} as Env["ASSETS"],
		BETTER_AUTH_SECRET: "synthetic-secret-at-least-32-characters-long",
		BETTER_AUTH_URL: BASE_URL,
		ENVIRONMENT: "production",
		MARKETING_SEND_SECRET: SEND_SECRET,
		MARKETING_UNSUBSCRIBE_SECRET: UNSUBSCRIBE_SECRET,
		MARKETING_POSTAL_ADDRESS: POSTAL,
		...(email === undefined ? {} : { EMAIL: email }),
		...rest,
	}
}

export function insertUser(database: Database, id: string, email = `${id}@example.test`): void {
	database
		.query(
			'insert into "user" ("id","name","email","emailVerified","createdAt","updatedAt") values (?,?,?,?,?,?)',
		)
		.run(id, id, email, 1, NOW, NOW)
}

export function insertConsent(
	database: Database,
	row: {
		id: string
		userId: string
		optedIn: boolean
		language?: "en" | "th"
		givenAt?: string
		withdrawnAt?: string | null
	},
): void {
	database
		.query(
			'insert into "marketingConsent" ("id","userId","optedIn","wordingVersion","source","language","givenAt","withdrawnAt") values (?,?,?,?,?,?,?,?)',
		)
		.run(
			row.id,
			row.userId,
			row.optedIn ? 1 : 0,
			"2026-11-27",
			"account",
			row.language ?? "en",
			row.givenAt ?? NOW,
			row.withdrawnAt ?? null,
		)
}

export function consentRows(database: Database): { source: string; optedIn: number }[] {
	return database
		.query('select "source","optedIn" from "marketingConsent" order by "rowid"')
		.all() as { source: string; optedIn: number }[]
}

export function sendRows(database: Database): { id: string }[] {
	return database.query('select "id" from "marketingSend"').all() as { id: string }[]
}
