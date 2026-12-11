import { describe, expect, test } from "bun:test"
import { makeIdentity, toHex } from "@trajectonomics/sync-core"
import { systemRandom } from "./core/random"
import { inviteLink, PERSON_TOKEN, toolCall } from "./integration-links"
import { push, seedSpace, txFields } from "./integration-seed"
import { admitReader, makeOwnerSpace } from "./sync/test-owner"
import { envelopeToWire } from "./sync/test-owner-wire"
import {
	removeTempDir,
	startTestIssuer,
	startTestMcp,
	startTestRelay,
	tempDir,
} from "./sync/test-relay"
import { tokenHashOf } from "./sync/token-index"

const OWNER = "acc-owner"
const MCP_ACCOUNT = "acc-mcp"
const RELAY_TOKEN = "r".repeat(48)
const ADMIN_SECRET = "a".repeat(48)
const ISSUED_TOKEN = `mcp_${"i".repeat(43)}`

type Stoppable = { readonly stop: () => Promise<void> }

async function runScenario(mode: "platform" | "none"): Promise<void> {
	const stops: Stoppable[] = []
	const random = systemRandom
	try {
		const started = await startModeRelay(mode, stops)
		const { relay, ownerToken, mcpRelayToken } = started
		const space = await makeOwnerSpace(random, OWNER)
		const call = async (method: string, path: string, body?: unknown): Promise<void> => {
			const reply = await fetch(`${relay.origin}${path}`, {
				method,
				headers: { authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body),
			})
			if (!reply.ok)
				throw new Error(`${method} ${path} answered ${reply.status}: ${await reply.text()}`)
		}
		await seedSpace(space, call)
		const link = await inviteLink(space, call, relay.origin)
		const mcp = makeIdentity(random)
		const mcpData = tempDir("mcp-data-")
		stops.push({ stop: async () => removeTempDir(mcpData) })
		const server = await startTestMcp({
			PATH: process.env["PATH"] ?? "",
			MCP_RELAY_URL: relay.origin,
			MCP_RELAY_AUTH: mode,
			MCP_RELAY_TOKEN: mcpRelayToken,
			MCP_ACCOUNT_ID: MCP_ACCOUNT,
			MCP_IDENTITY_X25519_HEX: toHex(mcp.x25519Private),
			MCP_IDENTITY_ED25519_SEED_HEX: toHex(mcp.ed25519Seed),
			MCP_TOKENS: `${OWNER}=${PERSON_TOKEN}`,
			MCP_ADMIN_SECRET: ADMIN_SECRET,
			// None mode cannot take the invite join, so the operator provisions the grant instead.
			...(mode === "none" ? { MCP_GRANTS: `${OWNER}=${space.spaceId}` } : {}),
			MCP_DATA: mcpData,
			MCP_PORT: "0",
		})
		stops.push(server)
		const setup = await fetch(`${server.origin}/setup/invite`, {
			method: "POST",
			headers: { authorization: `Bearer ${PERSON_TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({ link }),
		})
		if (mode === "none") {
			// A none-mode relay has one account, so it refuses a join from this server's account.
			// Admission below stands in for the owner approving in OpenJot after a platform-mode join.
			expect(setup.status).toBe(400)
			const refused = (await setup.json()) as { error: string }
			expect(refused.error).toBe("join-unsupported-in-none-mode")
		} else {
			expect(setup.status).toBe(201)
			// The platform issues a token the same way: register its hash, never the token itself.
			const issued = await fetch(`${server.origin}/admin/mcp-token`, {
				method: "POST",
				headers: { authorization: `Bearer ${ADMIN_SECRET}`, "content-type": "application/json" },
				body: JSON.stringify({
					accountId: OWNER,
					tokenHash: tokenHashOf(ISSUED_TOKEN),
					issuedAt: Date.now() - 1000,
					expiresAt: Date.now() + 3_600_000,
				}),
			})
			expect(issued.status).toBe(201)
		}
		const admitted = await admitReader(space, random, {
			accountId: MCP_ACCOUNT,
			x25519: toHex(mcp.x25519Public),
			ed25519: toHex(mcp.ed25519Public),
		})
		await call("POST", `/v1/spaces/${space.spaceId}/log`, {
			entry: admitted.entry,
			envelopes: admitted.envelopes.map(envelopeToWire),
		})
		await push(
			space,
			call,
			"ledger.transaction",
			"tx-noodles",
			txFields("2026-11-15", "Noodles", "-50.00", 3000),
		)
		if (mode === "none") await expectNoneLimitation(server.origin)
		else await expectPlatformAnswers(server.origin, ISSUED_TOKEN)
	} finally {
		for (const stoppable of stops.reverse()) await stoppable.stop()
	}
}

async function startModeRelay(
	mode: "platform" | "none",
	stops: Stoppable[],
): Promise<{
	readonly relay: Awaited<ReturnType<typeof startTestRelay>>
	readonly ownerToken: string
	readonly mcpRelayToken: string
}> {
	const issuer = mode === "platform" ? await startTestIssuer() : undefined
	if (issuer !== undefined) stops.push(issuer)
	const relay =
		issuer === undefined
			? await startTestRelay({ token: RELAY_TOKEN, account: OWNER })
			: await startTestRelay({ platform: { issuer: issuer.origin, audience: issuer.audience } })
	stops.push(relay)
	return {
		relay,
		ownerToken: issuer === undefined ? RELAY_TOKEN : await issuer.mint(OWNER),
		mcpRelayToken: issuer === undefined ? RELAY_TOKEN : await issuer.mint(MCP_ACCOUNT),
	}
}

async function expectNoneLimitation(origin: string): Promise<void> {
	// The relay serves only its one account's envelopes, so this reader can never open
	// its keys there: the space syncs its log but no record decrypts. Asserted, not hidden.
	const spaces = (await toolCall(origin, "spaces", {})) as {
		spaces: { records: number; problems: string[] }[]
	}
	expect(spaces.spaces[0]?.records).toBe(0)
	expect(spaces.spaces[0]?.problems.join(" ")).toContain("unknown-epoch")
}

async function expectPlatformAnswers(origin: string, token: string): Promise<void> {
	const balances = await toolCall(origin, "wallet_balances", {}, token)
	const wallet = (balances as { balances: { accountId: string; balance: string }[] }).balances.find(
		(row) => row.accountId === "wallet-1",
	)
	expect(wallet?.balance).toBe("4800.00")
	const categories = await toolCall(origin, "spending_by_category", { month: "2026-12" }, token)
	const categoryRows = (categories as { categories: { name: string; total: string }[] }).categories
	expect(categoryRows).toContainEqual(expect.objectContaining({ name: "Food", total: "150.00" }))
	const monthly = await toolCall(origin, "monthly_totals", {}, token)
	const monthRows = (monthly as { months: Record<string, string>[] }).months
	expect(monthRows).toContainEqual(
		expect.objectContaining({
			month: "2026-12",
			income: "5000.00",
			expenses: "150.00",
			net: "4850.00",
		}),
	)
}

describe("the hosted shape against a real relay", () => {
	test("platform mode: the MCP joins as a reader and answers from the synced records", async () => {
		await runScenario("platform")
	})

	test("none mode: setup is refused and no record decrypts, by the relay's one-account design", async () => {
		await runScenario("none")
	})
})
