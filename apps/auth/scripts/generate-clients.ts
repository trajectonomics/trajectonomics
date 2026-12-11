/**
 * Writes a first-party client migration from the manifest in `src/core/` and refuses to overwrite
 * one. The list is explicit per file, never the whole manifest:
 *
 *   bun run clients:sql      # migrations/0003_oauth_clients.sql (history, frozen)
 *   bun run clients:openjot  # migrations/0007_openjot_client.sql
 *   bun run clients:canary   # migrations/0011_sync_canary_client.sql
 *   bun run clients:mcp      # migrations/0013_mcp_client.sql
 *
 * Production keeps `clientPrivileges` closed, so the first-party clients cannot be registered over
 * HTTP. A committed migration is history; a later manifest change ships as a new numbered file with
 * its own lists (ADR 0002, ADR 0007, ADR 0010). `src/core/clients-migration.test.ts` fails when a
 * committed file and this generator's output for its lists drift.
 */
import { writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { clientsSql } from "./client-migration-sql"
import {
	CANARY_SEEDED_AT,
	CLIENTS_0003,
	CLIENTS_0007,
	CLIENTS_0011,
	CLIENTS_0013,
	MCP_SEEDED_AT,
	OPENJOT_SEEDED_AT,
	RESOURCES_0003,
	RESOURCES_0007,
	RESOURCES_0011,
	RESOURCES_0013,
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
	"0011": {
		out: "migrations/0011_sync_canary_client.sql",
		sql: () =>
			clientsSql({
				clients: CLIENTS_0011,
				resources: RESOURCES_0011,
				createdAt: CANARY_SEEDED_AT,
				command: "bun run clients:canary",
			}),
	},
	"0013": {
		out: "migrations/0013_mcp_client.sql",
		sql: () =>
			clientsSql({
				clients: CLIENTS_0013,
				resources: RESOURCES_0013,
				createdAt: MCP_SEEDED_AT,
				command: "bun run clients:mcp",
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
