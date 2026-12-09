import { join, resolve } from "node:path"
import { inheritedEnv } from "./env"

const REPO = resolve(import.meta.dir, "..", "..", "..")

/** The self-hosted relay's command-line entry point, in this repository: `apps/relay/src/bun/cli.ts`. */
export const RELAY_CLI: string = join(REPO, "apps/relay/src/bun/cli.ts")

/** How the self-hosted relay checks its callers: its own token, or a platform issuer's. */
export type RelayAuth =
	| { readonly mode: "none"; readonly token: string }
	| { readonly mode: "platform"; readonly issuer: string; readonly audience: string }

/** What the relay is started with: its data directory, its auth, and its port (0 picks a free one). */
export type RelaySettings = {
	readonly dataDir: string
	readonly auth: RelayAuth
	readonly port: number
}

/** The relay's environment: the parent's, minus `RELAY_*`, plus the settings the self-hosted server reads. */
export function relayEnv(
	parent: Readonly<Record<string, string | undefined>>,
	settings: RelaySettings,
): Record<string, string> {
	const inherited = inheritedEnv(parent)
	const base = {
		RELAY_DATA: settings.dataDir,
		RELAY_HOST: "127.0.0.1",
		RELAY_PORT: String(settings.port),
	}
	if (settings.auth.mode === "platform") {
		return {
			...inherited,
			...base,
			RELAY_AUTH: "platform",
			RELAY_ISSUER: settings.auth.issuer,
			RELAY_AUDIENCE: settings.auth.audience,
		}
	}
	return { ...inherited, ...base, RELAY_TOKEN: settings.auth.token, RELAY_AUTH: "none" }
}

/** Everything the relay printed, in arrival order: the privacy search reads it, and a failure shows it. */
export class LogBuffer {
	#text = ""

	append(text: string): void {
		this.#text += text
	}

	text(): string {
		return this.#text
	}
}

/** The parts of a spawned process this package uses. */
export type Child = {
	readonly stdout: ReadableStream<Uint8Array>
	readonly stderr: ReadableStream<Uint8Array>
	readonly exited: Promise<number>
	kill(signal?: NodeJS.Signals | number): void
}

/** Reads a stream to its end, handing each decoded chunk to `onText`. */
export async function pump(
	stream: ReadableStream<Uint8Array>,
	onText: (text: string) => void,
): Promise<void> {
	const decoder = new TextDecoder()
	for await (const chunk of stream) onText(decoder.decode(chunk, { stream: true }))
	onText(decoder.decode())
}

/** The exit code if the process exits within `ms`, or `undefined` if it does not. */
export function exitedWithin(exited: Promise<number>, ms: number): Promise<number | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const timeout = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), ms)
	})
	return Promise.race([exited, timeout]).finally(() => clearTimeout(timer))
}
