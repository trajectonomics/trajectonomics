import { join, resolve } from "node:path"
import { inheritedEnv } from "./env"

const REPO = resolve(import.meta.dir, "..", "..", "..")

/** The self-hosted relay's command-line entry point, in this repository: `apps/relay/src/bun/cli.ts`. */
export const RELAY_CLI: string = join(REPO, "apps/relay/src/bun/cli.ts")

/** What the relay is started with: its data directory, its token, and its port (0 picks a free one). */
export type RelaySettings = {
	readonly dataDir: string
	readonly token: string
	readonly port: number
}

/** The relay's environment: the parent's, minus `RELAY_*`, plus the settings the self-hosted server reads. */
export function relayEnv(
	parent: Readonly<Record<string, string | undefined>>,
	settings: RelaySettings,
): Record<string, string> {
	return {
		...inheritedEnv(parent),
		RELAY_DATA: settings.dataDir,
		RELAY_HOST: "127.0.0.1",
		RELAY_PORT: String(settings.port),
		RELAY_TOKEN: settings.token,
		RELAY_AUTH: "none",
	}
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
