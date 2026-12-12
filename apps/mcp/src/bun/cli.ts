#!/usr/bin/env bun
import { ed25519PublicKey, makeIdentity, toHex, x25519PublicKey } from "@trajectonomics/sync-core"
import { createFetchHandler } from "../core/handler"
import { systemRandom } from "../core/random"
import { type Env, settingsFrom } from "./config"
import { SqliteStore } from "./sqlite-store"

const USAGE = ["usage: bun src/bun/cli.ts [serve]", "       bun src/bun/cli.ts keygen"].join("\n")

/** The exit code of a command: 0 on success, 1 on a refused start, 2 on bad usage or settings. */
export async function runCli(argv: readonly string[], env: Env): Promise<number> {
	const [command = "serve", ...args] = argv
	if (command === "serve" && args.length === 0) return serve(env)
	if (command === "keygen" && args.length === 0) return keygen()
	console.error(USAGE)
	return 2
}

/** Prints a fresh reader identity pair as env lines, for the operator to keep as secrets. Nothing is stored. */
function keygen(): number {
	const identity = makeIdentity(systemRandom)
	console.log(`MCP_IDENTITY_X25519_HEX=${toHex(identity.x25519Private)}`)
	console.log(`MCP_IDENTITY_ED25519_SEED_HEX=${toHex(identity.ed25519Seed)}`)
	console.log(
		`# public keys, for checking the card in OpenJot: x25519=${toHex(x25519PublicKey(identity.x25519Private))} ed25519=${toHex(ed25519PublicKey(identity.ed25519Seed))}`,
	)
	return 0
}

async function serve(env: Env): Promise<number> {
	const parsed = settingsFrom(env)
	if (!parsed.ok) {
		for (const error of parsed.errors) console.error(`mcp: ${error}`)
		return 2
	}
	const { config, dataDir, host, port } = parsed.settings
	const store = new SqliteStore(dataDir, config.grants)
	const handler = createFetchHandler({
		config,
		store,
		tokenIndex: store,
		random: systemRandom,
		now: () => Date.now(),
	})
	const server = Bun.serve({ hostname: host, port, fetch: handler })
	console.log(`openjot-mcp listening on ${server.url} (relay ${config.relayUrl})`)
	return untilSignal(server)
}

function untilSignal(server: ReturnType<typeof Bun.serve>): Promise<number> {
	return new Promise((resolve) => {
		const stop = (code: number) => {
			server.stop()
			resolve(code)
		}
		process.once("SIGINT", () => stop(0))
		process.once("SIGTERM", () => stop(0))
	})
}

if (import.meta.main) {
	const code = await runCli(Bun.argv.slice(2), process.env)
	process.exit(code)
}
