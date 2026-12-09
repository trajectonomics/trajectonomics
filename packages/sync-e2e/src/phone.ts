import { join } from "node:path"
import { failureOf, statusOf, textOf } from "./phone-reply"
import { phoneEnv, type RunResult, runPhone } from "./phone-run"
import type { RecordInput, SyncStatus, TryResult } from "./phone-types"

/** One phone: a `sync-phone` directory, the binary that drives it, and the sink its traffic falls back to. */
export class Phone {
	readonly dir: string
	readonly dbPath: string
	readonly #bin: string
	readonly #env: Record<string, string>
	#log = ""

	constructor(dir: string, bin: string, sinkUrl: string) {
		this.dir = dir
		this.dbPath = join(dir, "moojot.sqlite3")
		this.#bin = bin
		this.#env = phoneEnv(process.env, sinkUrl)
	}

	/** Every stderr line the phone has written, for the privacy search. */
	log(): string {
		return this.#log
	}

	/** Runs one command and returns what it gave, whatever its exit code. */
	async run(command: string, input: unknown = {}): Promise<RunResult> {
		const result = await runPhone(this.#bin, this.dir, command, input, this.#env)
		this.#log += result.stderr
		return result
	}

	/** Runs one command for a journey that expects a refusal: a result that says so, not a throw. */
	async tryRun(command: string, input: unknown = {}): Promise<TryResult> {
		const result = await this.run(command, input)
		const reply = result.reply
		if (result.exit === 0 && reply !== undefined && reply["ok"] === true) return { ok: true, reply }
		const failure = failureOf(command, result)
		return { ok: false, exit: result.exit, code: failure.code, stderr: result.stderr }
	}

	/** Turns Sync on and returns the recovery key, which is shown once. */
	async turnOn(relayUrl: string, token: string, password: string): Promise<string> {
		return textOf(await this.#call("turn-on", { relayUrl, token, password }), "recoveryKey")
	}

	/** Adds this phone to an account that has Sync on, with the password or the recovery key. */
	async addPhone(
		relayUrl: string,
		token: string,
		options: { readonly password?: string; readonly recoveryKey?: string } = {},
	): Promise<void> {
		const password = options.password ?? null
		const recoveryKey = options.recoveryKey ?? null
		await this.#call("add-phone", { relayUrl, token, password, recoveryKey })
	}

	/** One sync run, and the status it leaves. */
	async sync(): Promise<SyncStatus> {
		return statusOf(await this.#call("sync", {}))
	}

	/** Decides the held changes: approve them, or deny them. */
	async decide(approve: boolean): Promise<SyncStatus> {
		return statusOf(await this.#call("decide", { approve }))
	}

	/** The status as it stands, without a run. */
	async status(): Promise<SyncStatus> {
		return statusOf(await this.#call("status", {}))
	}

	/** Runs SQL on the phone's own connection, so the sync triggers fire as they do for any write. */
	async sql(text: string): Promise<void> {
		await this.#call("sql", { sql: text })
	}

	/** Saves a record through the engine's own write, and returns its id. */
	async upsertRecord(input: RecordInput): Promise<string> {
		return textOf(await this.#call("upsert-record", input), "id")
	}

	/** Deletes a record with the app's own delete. */
	async deleteRecord(id: string): Promise<void> {
		await this.#call("delete-record", { id })
	}

	/** Posts the recurring rules that are due on `today`, and returns how many it posted. */
	async postRecurring(today: string): Promise<number> {
		const posted = (await this.#call("post-recurring", { today }))["posted"]
		if (typeof posted !== "number") {
			throw new TypeError("sync-phone replied without a count of posted rules")
		}
		return posted
	}

	/** The phone's device id, or nothing on a restored copy that has not been added back. */
	async deviceId(): Promise<string | null> {
		const id = (await this.#call("device-id", {}))["deviceId"]
		return typeof id === "string" ? id : null
	}

	/** Turns Sync off on this phone, and removes its keystore. */
	async turnOff(): Promise<void> {
		await this.#call("turn-off", {})
	}

	async #call(command: string, input: unknown): Promise<Record<string, unknown>> {
		const result = await this.run(command, input)
		const reply = result.reply
		if (result.exit === 0 && reply !== undefined && reply["ok"] === true) return reply
		throw failureOf(command, result)
	}
}
