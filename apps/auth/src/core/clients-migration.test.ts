import { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { clientsSql } from "../../scripts/client-migration-sql"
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
} from "../../scripts/clients-sql"
import { RELAY_IDENTIFIER_0003 } from "../../scripts/frozen-relay-0003"
import { OAUTH_CLIENTS } from "./clients"
import { OAUTH_RESOURCES, RELAY_AUDIENCE } from "./resources"

function committed(file: string): string {
	return readFileSync(new URL(`../../migrations/${file}`, import.meta.url), "utf8")
}

/** The committed migrations in the order the deploy workflow applies them. */
function migrationFiles(): string[] {
	return readdirSync(new URL("../../migrations/", import.meta.url), { encoding: "utf8" })
		.filter((file) => file.endsWith(".sql"))
		.sort()
}

describe("0003_oauth_clients.sql", () => {
	it("matches what `bun run clients:sql` generates for the frozen rows, byte for byte", () => {
		expect(committed("0003_oauth_clients.sql")).toBe(
			clientsSql({ clients: CLIENTS_0003, resources: RESOURCES_0003, createdAt: SEEDED_AT }),
		)
	})
})

describe("0007_openjot_client.sql", () => {
	it("matches what `bun run clients:openjot` generates for the account audience and OpenJot", () => {
		expect(committed("0007_openjot_client.sql")).toBe(
			clientsSql({
				clients: CLIENTS_0007,
				resources: RESOURCES_0007,
				createdAt: OPENJOT_SEEDED_AT,
				command: "bun run clients:openjot",
			}),
		)
	})
})

describe("0011_sync_canary_client.sql", () => {
	it("matches what `bun run clients:canary` generates for the sync canary, byte for byte", () => {
		expect(committed("0011_sync_canary_client.sql")).toBe(
			clientsSql({
				clients: CLIENTS_0011,
				resources: RESOURCES_0011,
				createdAt: CANARY_SEEDED_AT,
				command: "bun run clients:canary",
			}),
		)
	})
})

describe("0013_mcp_client.sql", () => {
	it("matches what `bun run clients:mcp` generates for the MCP reader, byte for byte", () => {
		expect(committed("0013_mcp_client.sql")).toBe(
			clientsSql({
				clients: CLIENTS_0013,
				resources: RESOURCES_0013,
				createdAt: MCP_SEEDED_AT,
				command: "bun run clients:mcp",
			}),
		)
	})
})

describe("the client migrations", () => {
	it("cover every manifest entry exactly once", () => {
		const clientIds = [...CLIENTS_0003, ...CLIENTS_0007, ...CLIENTS_0011, ...CLIENTS_0013].map(
			(client) => client.clientId,
		)
		expect(new Set(clientIds).size).toBe(clientIds.length)
		expect([...clientIds].sort()).toEqual(OAUTH_CLIENTS.map((client) => client.clientId).sort())

		// 0009 renames the relay that 0003 inserted, so its manifest identifier is the renamed one.
		const identifiers = [
			...RESOURCES_0003,
			...RESOURCES_0007,
			...RESOURCES_0011,
			...RESOURCES_0013,
		].map((resource) =>
			resource.identifier === RELAY_IDENTIFIER_0003 ? RELAY_AUDIENCE : resource.identifier,
		)
		expect(new Set(identifiers).size).toBe(identifiers.length)
		expect([...identifiers].sort()).toEqual(
			OAUTH_RESOURCES.map((resource) => resource.identifier).sort(),
		)
	})
})

describe("0009_relay_audience.sql", () => {
	it("moves the relay resource to the manifest's audience when the migrations apply in order", () => {
		const database = new Database(":memory:")
		for (const file of migrationFiles()) database.exec(committed(file))

		const rows = database
			.query(`select "identifier" from "oauthResource" order by "identifier"`)
			.all() as { identifier: string }[]
		const identifiers = rows.map((row) => row.identifier)
		expect(identifiers).toContain(RELAY_AUDIENCE)
		expect(identifiers).not.toContain(RELAY_IDENTIFIER_0003)
		expect(identifiers).toEqual(OAUTH_RESOURCES.map((resource) => resource.identifier).sort())
	})

	it("moves a client's link to the relay resource with it, under D1's foreign keys and transaction", () => {
		const database = new Database(":memory:")
		database.exec("pragma foreign_keys = on")
		for (const file of migrationFiles().filter((name) => name < "0009")) {
			database.exec(committed(file))
		}
		database.exec(
			`insert into "oauthClientResource" ("id", "clientId", "resourceId", "metadata", "createdAt") values ('link_openjot_relay', 'openjot', '${RELAY_IDENTIFIER_0003}', null, '2026-12-08T00:00:00.000Z')`,
		)
		database.transaction(() => database.exec(committed("0009_relay_audience.sql")))()
		const link = database
			.query(`select "resourceId" from "oauthClientResource" where "id" = 'link_openjot_relay'`)
			.get() as { resourceId: string }
		expect(link.resourceId).toBe(RELAY_AUDIENCE)
	})
})

describe("0010_sync_canary_scope.sql", () => {
	it("gives the relay the manifest's allowlist, sync:canary included, once the migrations apply in order", () => {
		const database = new Database(":memory:")
		for (const file of migrationFiles()) database.exec(committed(file))

		const row = database
			.query(`select "allowedScopes" from "oauthResource" where "identifier" = ?`)
			.get(RELAY_AUDIENCE) as { allowedScopes: string }
		const relay = OAUTH_RESOURCES.find((resource) => resource.identifier === RELAY_AUDIENCE)
		expect(relay).toBeDefined()
		expect(JSON.parse(row.allowedScopes)).toEqual([...(relay?.allowedScopes ?? [])])
		expect(JSON.parse(row.allowedScopes)).toContain("sync:canary")
		expect(JSON.parse(row.allowedScopes)).toContain("sync:mcp")
	})
})
