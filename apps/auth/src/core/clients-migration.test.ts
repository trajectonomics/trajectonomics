import { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import {
	CLIENTS_0003,
	CLIENTS_0007,
	clientsSql,
	OPENJOT_SEEDED_AT,
	RESOURCES_0003,
	RESOURCES_0007,
	SEEDED_AT,
} from "../../scripts/clients-sql"
import { RELAY_IDENTIFIER_0003 } from "../../scripts/frozen-relay-0003"
import { OAUTH_CLIENTS } from "./clients"
import { OAUTH_RESOURCES, RELAY_AUDIENCE } from "./resources"

function committed(file: string): string {
	return readFileSync(new URL(`../../migrations/${file}`, import.meta.url), "utf8")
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

describe("the client migrations", () => {
	it("cover every manifest entry exactly once", () => {
		const clientIds = [...CLIENTS_0003, ...CLIENTS_0007].map((client) => client.clientId)
		expect(new Set(clientIds).size).toBe(clientIds.length)
		expect([...clientIds].sort()).toEqual(OAUTH_CLIENTS.map((client) => client.clientId).sort())

		// 0009 renames the relay that 0003 inserted, so its manifest identifier is the renamed one.
		const identifiers = [...RESOURCES_0003, ...RESOURCES_0007].map((resource) =>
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
		const files = readdirSync(new URL("../../migrations/", import.meta.url), {
			encoding: "utf8",
		})
			.filter((file) => file.endsWith(".sql"))
			.sort()
		for (const file of files) database.exec(committed(file))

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
		const files = readdirSync(new URL("../../migrations/", import.meta.url), { encoding: "utf8" })
			.filter((file) => file.endsWith(".sql"))
			.sort()
		for (const file of files.filter((name) => name < "0009")) database.exec(committed(file))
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
