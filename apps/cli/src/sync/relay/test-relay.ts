import { resolve } from "node:path"
import { makeTempDir } from "../../temp-dir"
import { type Child, spawnListening, stopChild } from "./test-child"

/** The repository's own relay server (`apps/relay`), which the tests run as a separate process. */
const RELAY_CLI = resolve(import.meta.dir, "../../../../relay/src/bun/cli.ts")

/** The line the relay prints once it listens, with its origin. */
const LISTENING = /relay listening on (http:\/\/\S+)/

export type TestRelay = {
	/** The origin the relay listens on, such as `http://127.0.0.1:49152`. */
	readonly origin: string
	/** The relay's scratch data directory, `RELAY_DATA`: a test reads its files to check what the relay keeps. */
	readonly dataDir: string
	/** Stops the relay process and waits for it to exit. Safe to call more than once. */
	readonly stop: () => Promise<void>
}

/**
 * How a relay checks its callers. A `platform` relay accepts only tokens its `issuer` signed for its `audience`, such as the
 * test issuer's (ADR-0095 §1). The two origins are the issuer's and the relay's own audience names.
 */
export type PlatformAuth = { readonly issuer: string; readonly audience: string }

/**
 * Starts the repository's relay as a child process on a free loopback port, over a scratch data directory, and resolves once
 * it prints its origin. A `token` makes it require that bearer token on every request; `platform` makes it check the
 * platform's tokens instead. The child gets only the variables this helper sets, so the developer's `RELAY_*` settings cannot
 * change it. A relay that fails to start is stopped before the error is thrown.
 */
export async function startTestRelay(
	options: { readonly token?: string; readonly platform?: PlatformAuth } = {},
): Promise<TestRelay> {
	const dataDir = makeTempDir("traj-relay-")
	const { child, origin } = await spawnListening(
		"test relay",
		RELAY_CLI,
		{
			PATH: process.env["PATH"] ?? "",
			RELAY_DATA: dataDir,
			RELAY_PORT: "0",
			...(options.token === undefined ? {} : { RELAY_TOKEN: options.token }),
			...(options.platform === undefined ? {} : platformEnv(options.platform)),
		},
		LISTENING,
	)
	return { origin, dataDir, stop: () => stopChild(child) }
}

/** The relay's environment for platform sign-in: its auth mode, the issuer it trusts, and the audience its tokens name. */
function platformEnv(platform: PlatformAuth): Record<string, string> {
	return {
		RELAY_AUTH: "platform",
		RELAY_ISSUER: platform.issuer,
		RELAY_AUDIENCE: platform.audience,
	}
}

export type { Child }
