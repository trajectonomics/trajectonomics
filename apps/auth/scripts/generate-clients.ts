/**
 * Writes a first-party client migration from the manifest in `src/core/` and refuses to overwrite
 * one. The list is explicit per file, never the whole manifest:
 *
 *   bun run clients:sql      # migrations/0003_oauth_clients.sql (history, frozen)
 *   bun run clients:openjot  # migrations/0007_openjot_client.sql
 *
 * Production keeps `clientPrivileges` closed, so the first-party clients cannot be registered over
 * HTTP. A committed migration is history; a later manifest change ships as a new numbered file with
 * its own lists (ADR 0002, ADR 0007). `src/core/clients-migration.test.ts` fails when a committed
 * file and this generator's output for its lists drift.
 */
import { writeFileSync } from "node:fs"
import { resolve } from "node:path"
import {
	CLIENTS_0003,
	CLIENTS_0007,
	clientsSql,
	OPENJOT_SEEDED_AT,
	RESOURCES_0003,
	RESOURCES_0007,
	SEEDED_AT,
} from "./clients-sql"

type Target = { out: string; sql: () => string }

const TARGETS: Readonly<Record<string, Target>> = {
	"0003": {
		out: "migrations/0003_oauth_clients.sql",
		sql: () =>
			clientsSql({ clients: CLIENTS_0003, resources: RESOURCES_0003, createdAt: SEEDED_AT }),
	},
	"0007": {
		out: "migrations/0007_openjot_client.sql",
		sql: () =>
			clientsSql({
				clients: CLIENTS_0007,
				resources: RESOURCES_0007,
				createdAt: OPENJOT_SEEDED_AT,
				command: "bun run clients:openjot",
			}),
	},
}

const mode = process.argv[2] ?? "0003"
const target = TARGETS[mode]
if (target === undefined) {
	throw new Error(
		`unknown client migration "${mode}"; use one of ${Object.keys(TARGETS).join(", ")}`,
	)
}

const destination = resolve(process.cwd(), target.out)
try {
	writeFileSync(destination, target.sql(), { flag: "wx" })
} catch (error) {
	if ((error as NodeJS.ErrnoException).code === "EEXIST") {
		console.error(
			`${target.out} already exists and is never regenerated; a manifest change is a new numbered migration (ADR 0002).`,
		)
		process.exit(1)
	}
	throw error
}
console.log(`wrote ${target.out}`)
