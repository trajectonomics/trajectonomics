import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { spawnListening, stopChild } from "./test-child"

/** The repository scripts the tests run as separate processes. */
const RELAY_CLI = resolve(import.meta.dir, "../../../relay/src/bun/cli.ts")
const ISSUER_CLI = resolve(import.meta.dir, "../../../relay/src/bun/test-issuer-main.ts")
const MCP_CLI = resolve(import.meta.dir, "../bun/cli.ts")

/** The audience the test issuer's tokens name, and a platform relay trusts it for. */
export const TEST_AUDIENCE = "https://sync.test"

/** A scratch directory under the OS temp dir, removed by `removeTempDir`. */
export function tempDir(prefix: string): string {
	return mkdtempSync(join(tmpdir(), prefix))
}

/** Removes a directory `tempDir` made. */
export function removeTempDir(dir: string): void {
	rmSync(dir, { recursive: true, force: true })
}

/** Starts the repository relay as a child process on a free loopback port, over a scratch data directory. */
export async function startTestRelay(options: {
	readonly token?: string
	readonly account?: string
	readonly platform?: { readonly issuer: string; readonly audience: string }
}): Promise<{ readonly origin: string; readonly stop: () => Promise<void> }> {
	const dataDir = tempDir("mcp-relay-")
	const { child, origin } = await spawnListening(
		"test relay",
		RELAY_CLI,
		relayEnv(dataDir, options),
		/relay listening on (http:\/\/\S+)/,
	)
	return {
		origin,
		stop: async () => {
			await stopChild(child)
			removeTempDir(dataDir)
		},
	}
}

function relayEnv(
	dataDir: string,
	options: {
		readonly token?: string
		readonly account?: string
		readonly platform?: { readonly issuer: string; readonly audience: string }
	},
): Record<string, string> {
	return {
		PATH: process.env["PATH"] ?? "",
		RELAY_DATA: dataDir,
		RELAY_PORT: "0",
		...(options.token === undefined ? {} : { RELAY_TOKEN: options.token }),
		...(options.account === undefined ? {} : { RELAY_ACCOUNT: options.account }),
		...(options.platform === undefined
			? {}
			: {
					RELAY_AUTH: "platform",
					RELAY_ISSUER: options.platform.issuer,
					RELAY_AUDIENCE: options.platform.audience,
				}),
	}
}

/** Starts the relay's test issuer, which mints platform tokens for any subject. */
export async function startTestIssuer(): Promise<{
	readonly origin: string
	readonly audience: string
	readonly mint: (subject: string) => Promise<string>
	readonly stop: () => Promise<void>
}> {
	const { child, origin } = await spawnListening(
		"test issuer",
		ISSUER_CLI,
		{ PATH: process.env["PATH"] ?? "", ISSUER_PORT: "0" },
		/test issuer listening on (http:\/\/\S+)/,
	)
	return {
		origin,
		audience: TEST_AUDIENCE,
		mint: async (subject) => {
			const url = new URL("/mint", origin)
			url.searchParams.set("sub", subject)
			url.searchParams.set("audience", TEST_AUDIENCE)
			const answer = await fetch(url)
			if (!answer.ok) throw new Error(`the test issuer refused to mint: ${answer.status}`)
			return answer.text()
		},
		stop: () => stopChild(child),
	}
}

/** Starts this package's MCP server as a child process on a free loopback port. */
export async function startTestMcp(
	env: Record<string, string>,
): Promise<{ readonly origin: string; readonly stop: () => Promise<void> }> {
	const { child, origin } = await spawnListening(
		"test mcp",
		MCP_CLI,
		env,
		/openjot-mcp listening on (http:\/\/\S+)/,
	)
	return { origin, stop: () => stopChild(child) }
}
