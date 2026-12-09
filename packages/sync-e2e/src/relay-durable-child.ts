import { type ChildProcess, spawn } from "node:child_process"
import { track, untrack } from "./children"
import { exitedOf, exitedWithin, hasExited, killGroup, waitUntil } from "./relay-durable-wait"
import { LogBuffer } from "./relay-env"
import { freePort, RELAY_WRANGLER_CONFIG, varArgs, wranglerBin } from "./wrangler"

const STOP_GRACE_MS = 5_000
const READY_LINE = /Ready on /

/** What the hosted relay is started with: its persisted state, its issuer, and its admin token. */
export type DurableSettings = {
	readonly storageDir: string
	readonly issuer: string
	readonly audience: string
	readonly adminToken: string
}

/**
 * One `wrangler dev` process for the hosted relay. It runs detached, so `stop` kills its whole process
 * group and workerd does not outlive the run; it registers with `children.ts` like every other child.
 */
export class DurableChild {
	readonly logs: LogBuffer = new LogBuffer()
	#settings: DurableSettings
	#proc: ChildProcess | undefined
	#exited: Promise<number> | undefined
	#port: number | undefined
	#killable: { kill(signal?: NodeJS.Signals | number): void } | undefined

	constructor(settings: DurableSettings) {
		this.#settings = settings
	}

	get url(): string {
		if (this.#port === undefined) throw new Error("the durable relay has no port yet")
		return `http://127.0.0.1:${this.#port}`
	}

	/** Starts wrangler and resolves once it prints `Ready on` and `GET /healthz` answers 2xx. */
	async start(): Promise<void> {
		if (this.#proc !== undefined) throw new Error("the durable relay is already running")
		this.#port ??= await freePort()
		const args = [
			wranglerBin(),
			"dev",
			"--config",
			RELAY_WRANGLER_CONFIG,
			"--ip",
			"127.0.0.1",
			"--port",
			String(this.#port),
			"--persist-to",
			this.#settings.storageDir,
			...varArgs({
				RELAY_ISSUER: this.#settings.issuer,
				RELAY_AUDIENCE: this.#settings.audience,
				RELAY_STAGE: "open",
				ADMIN_TOKEN: this.#settings.adminToken,
				RELAY_TEST_HOOKS: "1",
			}),
		]
		const proc = spawn("node", args, {
			env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
			stdio: ["ignore", "pipe", "pipe"],
			detached: true,
		})
		this.#proc = proc
		// Taken at spawn, before anything can await: an `exit` listener attached later in `stop` would
		// never fire for a wrangler that crashed on its own, and `stop` would hang.
		this.#exited = exitedOf(proc)
		const killable = {
			kill: (signal?: NodeJS.Signals | number) => killGroup(proc, signal ?? "SIGKILL"),
		}
		this.#killable = killable
		track(killable)
		proc.stdout?.on("data", (chunk: Buffer) => this.logs.append(chunk.toString()))
		proc.stderr?.on("data", (chunk: Buffer) => this.logs.append(chunk.toString()))
		try {
			const logs = () => this.logs.text()
			await waitUntil(() => READY_LINE.test(this.logs.text()), "wrangler's ready line", logs)
			await waitUntil(async () => (await fetch(`${this.url}/healthz`)).ok, "the worker", logs)
		} catch (error) {
			await this.stop().catch(() => undefined)
			throw error
		}
	}

	/**
	 * Stops the process group with SIGTERM, then SIGKILL after a grace period, and awaits the exit taken at
	 * spawn. A child that already exited stops at once: its `exit` event has fired, so nothing is awaited.
	 */
	async stop(): Promise<void> {
		const proc = this.#proc
		if (proc === undefined) return
		this.#proc = undefined
		const exited = this.#exited
		this.#exited = undefined
		const killable = this.#killable
		this.#killable = undefined
		if (killable !== undefined) untrack(killable)
		if (hasExited(proc) || exited === undefined) return
		killGroup(proc, "SIGTERM")
		if ((await exitedWithin(exited, STOP_GRACE_MS)) === undefined) killGroup(proc, "SIGKILL")
		await exited
	}
}
