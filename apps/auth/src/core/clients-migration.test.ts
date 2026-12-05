import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import {
	CLIENTS_0003,
	CLIENTS_0007,
	clientsSql,
	OPENJOT_SEEDED_AT,
	RESOURCES_0003,
	RESOURCES_0007,
	SEEDED_AT,
} from "../../scripts/clients-sql"
import { OAUTH_CLIENTS } from "./clients"
import { OAUTH_RESOURCES } from "./resources"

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

		const identifiers = [...RESOURCES_0003, ...RESOURCES_0007].map(
			(resource) => resource.identifier,
		)
		expect(new Set(identifiers).size).toBe(identifiers.length)
		expect([...identifiers].sort()).toEqual(
			OAUTH_RESOURCES.map((resource) => resource.identifier).sort(),
		)
	})
})
