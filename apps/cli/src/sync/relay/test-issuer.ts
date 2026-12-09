import { resolve } from "node:path"
import { type Child, spawnListening, stopChild } from "./test-child"

/** The repository's test issuer (`apps/relay`), which the tests run as a separate process, as they run the relay. */
const ISSUER_CLI = resolve(import.meta.dir, "../../../../relay/src/bun/test-issuer-main.ts")

/** The line the issuer prints once it listens, with its origin. */
const LISTENING = /test issuer listening on (http:\/\/\S+)/

/** The audience the issuer's tokens name unless a caller asks for another, and the relay trusts it for. */
export const TEST_AUDIENCE = "https://sync.test"

export type TestIssuer = {
	/** The origin the issuer listens on: a platform relay's `RELAY_ISSUER`. */
	readonly origin: string
	/** The audience its tokens name: a platform relay's `RELAY_AUDIENCE`. */
	readonly audience: string
	/** A bearer token for `subject`, signed under the issuer's key. */
	readonly mint: (subject: string) => Promise<string>
	/** Stops the issuer process and waits for it to exit. Safe to call more than once. */
	readonly stop: () => Promise<void>
}

/** Starts the test issuer as a child process on a free loopback port, and resolves once it prints its origin. */
export async function startTestIssuer(): Promise<TestIssuer> {
	const { child, origin } = await spawnListening(
		"test issuer",
		ISSUER_CLI,
		{ PATH: process.env["PATH"] ?? "", ISSUER_PORT: "0" },
		LISTENING,
	)
	return {
		origin,
		audience: TEST_AUDIENCE,
		mint: (subject) => mintFrom(origin, subject),
		stop: () => stopChild(child),
	}
}

/** Asks the issuer for a token for `subject`, failing the test with the issuer's answer when it refuses. */
async function mintFrom(origin: string, subject: string): Promise<string> {
	const url = new URL("/mint", origin)
	url.searchParams.set("sub", subject)
	url.searchParams.set("audience", TEST_AUDIENCE)
	const answer = await fetch(url)
	if (!answer.ok) throw new Error(`the test issuer refused to mint: ${answer.status}`)
	return answer.text()
}

export type { Child }
