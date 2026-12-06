/** The two D1 reads the one-click unsubscribe makes before it writes (ADR 0009). */
import type { D1Database } from "@cloudflare/workers-types"

/** The person's newest consent answer, or null when they have none. */
export async function latestConsent(
	db: D1Database,
	userId: string,
): Promise<{ optedIn: unknown } | null> {
	return db
		.prepare(
			'select "optedIn" from "marketingConsent" where "userId" = ? order by "givenAt" desc, "id" desc limit 1',
		)
		.bind(userId)
		.first<{ optedIn: unknown }>()
}

/** Whether the user row still exists, so a token for a deleted account writes nothing. */
export async function userExists(db: D1Database, userId: string): Promise<boolean> {
	const row = await db
		.prepare('select "id" from "user" where "id" = ? limit 1')
		.bind(userId)
		.first()
	return row !== null
}
