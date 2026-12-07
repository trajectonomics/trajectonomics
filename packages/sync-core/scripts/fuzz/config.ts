/** A reproduction target: a whole target, one case of it, or one mutant of a case. */
export type Only = {
	readonly target: string
	readonly caseName?: string
	readonly index?: number
}

export type Config = {
	readonly seed: string
	readonly scale: number
	readonly argon2: boolean
	readonly callMs: number
	readonly minMutants: number | undefined
	readonly report: string | undefined
	readonly only: Only | undefined
}

type Env = Record<string, string | undefined>

function positive(text: string | undefined, fallback: number, name: string): number {
	if (text === undefined || text === "") return fallback
	const value = Number(text)
	if (!(value > 0)) throw new Error(`${name} must be a positive number, not "${text}"`)
	return value
}

/** Parses `<target>`, `<target>/<case name>` or `<target>/<case name>/<index>`. */
export function parseOnly(text: string | undefined): Only | undefined {
	if (text === undefined || text === "") return undefined
	const slash = text.indexOf("/")
	if (slash < 0) return { target: text }
	const target = text.slice(0, slash)
	const rest = text.slice(slash + 1)
	const indexed = /^(.*)\/(\d+)$/.exec(rest)
	if (indexed !== null) {
		return { target, caseName: indexed[1] ?? "", index: Number(indexed[2]) }
	}
	return { target, caseName: rest }
}

export function readConfig(env: Env): Config {
	const minText = env["SYNC_FUZZ_MIN_MUTANTS"]
	return {
		seed: env["SYNC_FUZZ_SEED"] || "sync-fuzz-1",
		scale: positive(env["SYNC_FUZZ_SCALE"], 1, "SYNC_FUZZ_SCALE"),
		argon2: env["SYNC_FUZZ_ARGON2"] === "1",
		callMs: positive(env["SYNC_FUZZ_CALL_MS"], 2000, "SYNC_FUZZ_CALL_MS"),
		minMutants: minText === undefined ? undefined : positive(minText, 1, "SYNC_FUZZ_MIN_MUTANTS"),
		report: env["SYNC_FUZZ_REPORT"] || undefined,
		only: parseOnly(env["SYNC_FUZZ_ONLY"]),
	}
}
