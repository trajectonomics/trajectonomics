import { type CliDevice, cliEnv, runCli } from "./cli-run"
import type { RecordingProxy } from "./proxy"

/** A CLI device as a journey holds it: its name, the CLI, its recording proxy and the relay address it uses. */
export type CliSetup = {
	readonly name: string
	readonly cli: Cli
	readonly proxy: RecordingProxy
	readonly relayUrl: string
}

/** What a refused CLI run reports: its exit code and the parsed `{"error":{...}}` envelope's body. */
export type CliFailure = {
	readonly exit: number
	readonly error: { readonly code: string; readonly [key: string]: unknown }
}

/** Options one CLI run: what to feed stdin, and the token to send as `TRAJ_SYNC_TOKEN`. */
export type CliRunOptions = { readonly stdin?: string; readonly token?: string }

/** The needle texts a failure message must never quote: the world's live needles, when it gives them. */
export type NeedleTexts = () => readonly string[]

/** One `openretire` device: a scratch `HOME` and `TRAJ_HOME`, the binary, and the sink behind its proxies. */
export class Cli {
	readonly home: string
	readonly trajHome: string
	readonly #bin: string
	readonly #sinkUrl: string
	readonly #needleTexts: NeedleTexts | undefined
	#stdout = ""
	#stderr = ""

	constructor(device: CliDevice, bin: string, sinkUrl: string, needleTexts?: NeedleTexts) {
		this.home = device.home
		this.trajHome = device.trajHome
		this.#bin = bin
		this.#sinkUrl = sinkUrl
		this.#needleTexts = needleTexts
	}

	/** Everything the CLI has printed on stdout, for the privacy search. */
	stdout(): string {
		return this.#stdout
	}

	/** Everything the CLI has printed on stderr, for the privacy search. */
	stderr(): string {
		return this.#stderr
	}

	/** Runs one command that must succeed, and returns its parsed stdout JSON. */
	async json<T>(args: readonly string[], opts: CliRunOptions = {}): Promise<T> {
		const result = await this.#run(args, opts)
		if (result.exit !== 0)
			throw new Error(`openretire ${args.join(" ")} exited ${result.exit}: ${result.stderr.trim()}`)
		try {
			return JSON.parse(result.stdout.trim()) as T
		} catch {
			throw new Error(
				`openretire ${args.join(" ")} printed no JSON on stdout: ${result.stdout.trim()}`,
			)
		}
	}

	/** Runs one command that must fail, and returns its exit code and parsed error body. */
	async fail(args: readonly string[], opts: CliRunOptions = {}): Promise<CliFailure> {
		const result = await this.#run(args, opts)
		const parsed = parseJson(result.stderr)
		const error = isRecord(parsed) && isRecord(parsed["error"]) ? parsed["error"] : undefined
		const code = error?.["code"]
		if (result.exit === 0 || typeof code !== "string")
			throw new Error(
				`openretire ${args.join(" ")} was expected to fail with an error code, exited ${result.exit}: ${this.#stderrDetail(result.stderr)}`,
			)
		return { exit: result.exit, error: error as CliFailure["error"] }
	}

	/**
	 * What a failure message may quote from stderr: its first 200 characters, but only when the whole
	 * of stderr holds no needle (a needle cut at the boundary would otherwise show its first half).
	 * Otherwise it names only stderr's length, so a memo or a secret in stderr can never reach a
	 * report through this error.
	 */
	#stderrDetail(stderr: string): string {
		const text = stderr.trim()
		const needles = this.#needleTexts?.() ?? []
		if (text !== "" && needles.every((needle) => needle === "" || !text.includes(needle))) {
			return text.slice(0, 200)
		}
		return `stderr holds ${Buffer.byteLength(text)} bytes`
	}

	async #run(args: readonly string[], opts: CliRunOptions) {
		const env = cliEnv({ home: this.home, trajHome: this.trajHome }, this.#sinkUrl, opts.token)
		const result = await runCli(this.#bin, args, {
			env,
			...(opts.stdin === undefined ? {} : { stdin: opts.stdin }),
		})
		this.#stdout += result.stdout
		this.#stderr += result.stderr
		return result
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The JSON `text` holds, or `undefined` when it holds none (empty stderr included), never a throw. */
function parseJson(text: string): unknown {
	const trimmed = text.trim()
	if (trimmed === "") return undefined
	try {
		return JSON.parse(trimmed) as unknown
	} catch {
		return undefined
	}
}
