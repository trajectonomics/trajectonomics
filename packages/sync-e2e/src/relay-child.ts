import { track, untrack } from "./children"
import { runRelayCli } from "./relay-cli"
import {
	type Child,
	exitedWithin,
	LogBuffer,
	pump,
	RELAY_CLI,
	type RelaySettings,
	relayEnv,
} from "./relay-env"

const LISTENING = /relay listening on (https?:\/\/\S+) /
const LISTEN_WINDOW = 4096
const LISTEN_TIMEOUT_MS = 60_000
const STOP_GRACE_MS = 10_000

/** One `serve` process over a data directory. Its output is kept in `logs`. It stops on SIGTERM, as the relay expects. */
export class RelayChild {
	readonly logs: LogBuffer = new LogBuffer()
	#settings: RelaySettings
	#proc: Child | undefined
	#pumps: Promise<void>[] = []
	#url = ""

	constructor(settings: RelaySettings) {
		this.#settings = settings
	}

	get url(): string {
		return this.#url
	}

	get port(): number {
		return this.#settings.port
	}

	get running(): boolean {
		return this.#proc !== undefined
	}

	/** Starts `serve` and resolves once it has printed its address. */
	async start(): Promise<void> {
		if (this.#proc !== undefined) throw new Error("the relay is already running")
		const proc = Bun.spawn([process.execPath, RELAY_CLI, "serve"], {
			env: relayEnv(process.env, this.#settings),
			stdout: "pipe",
			stderr: "pipe",
		})
		track(proc)
		this.#proc = proc
		this.#url = await this.#listening(proc)
		this.#settings = { ...this.#settings, port: Number(new URL(this.#url).port) }
	}

	/** Stops the relay with SIGTERM, SIGKILL after a grace period, and fails unless it exits 0. */
	async stop(): Promise<void> {
		const proc = this.#proc
		if (proc === undefined) return
		this.#proc = undefined
		proc.kill("SIGTERM")
		const graceful = await exitedWithin(proc.exited, STOP_GRACE_MS)
		if (graceful === undefined) proc.kill("SIGKILL")
		const code = graceful ?? (await proc.exited)
		untrack(proc)
		await Promise.all(this.#pumps)
		if (code !== 0) {
			throw new Error(`the relay did not stop cleanly: exit ${code}\n${this.logs.text()}`)
		}
	}

	/** Runs `cli.ts` with `args` against the same data directory, and returns its stdout. Its output joins the logs. */
	async cli(args: readonly string[]): Promise<string> {
		return runRelayCli(this.#settings, args, this.logs)
	}

	#listening(proc: Child): Promise<string> {
		return new Promise<string>((resolve, reject) => {
			let seen = ""
			const timer = setTimeout(() => {
				reject(
					new Error(
						`the relay did not listen within ${LISTEN_TIMEOUT_MS} ms:\n${this.logs.text()}`,
					),
				)
			}, LISTEN_TIMEOUT_MS)
			const onStdout = (text: string): void => {
				this.logs.append(text)
				seen = `${seen}${text}`.slice(-LISTEN_WINDOW)
				const match = LISTENING.exec(seen)
				if (match?.[1] !== undefined) {
					clearTimeout(timer)
					resolve(match[1])
				}
			}
			this.#pumps = [
				pump(proc.stdout, onStdout),
				pump(proc.stderr, (text) => this.logs.append(text)),
			]
			for (const pumped of this.#pumps) pumped.catch(reject)
			proc.exited.then((code) => {
				clearTimeout(timer)
				reject(new Error(`the relay exited with ${code} before it listened:\n${this.logs.text()}`))
			})
		})
	}
}
