import { appendFileSync } from "node:fs"
import { toHex } from "../../src/index"
import { canon } from "./canon"
import type { Verdict } from "./classify"
import { decodeStrict } from "./codec"
import type { Config } from "./config"
import type { Failure } from "./judge"
import type { Mutant } from "./mutate"
import { isObj } from "./ops-types"
import { normalize, pathOf, type Seg } from "./paths"
import type { Run } from "./run"
import type { Seed } from "./seeds"
import { parseKind, type Spec } from "./spec"
import type { Target } from "./target"

const PRINT_DEPTH = 64

/** The mutant with each base64url leaf written as hex, so a byte field reads the same way as in the vectors. */
export function printable(value: unknown, spec: Spec, segs: readonly Seg[] = []): unknown {
	if (segs.length > PRINT_DEPTH && typeof value === "object" && value !== null) return "<nested>"
	if (Array.isArray(value))
		return value.map((item, index) => printable(item, spec, [...segs, index]))
	if (isObj(value)) {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [key, printable(item, spec, [...segs, key])]),
		)
	}
	const norm = normalize(pathOf(segs))
	const token = Object.hasOwn(spec.leaves, norm) ? spec.leaves[norm] : undefined
	if (typeof value !== "string" || token === undefined || parseKind(token).base !== "b64u") {
		return value
	}
	const bytes = decodeStrict(value, "b64u")
	return bytes === undefined ? value : toHex(bytes)
}

/** Quotes a value for a POSIX shell: single quotes, with an embedded `'` written as `'\\''`. */
export function shellQuote(text: string): string {
	return `'${text.replace(/'/g, "'\\''")}'`
}

export type Reproduce = {
	readonly target: string
	readonly caseName: string
	readonly index: number
	readonly seed: string
	readonly argon2: boolean
}

/** The shell command that reruns one mutant; an Argon2 target needs `SYNC_FUZZ_ARGON2=1` to be selected. */
export function reproduceOf(site: Reproduce): string {
	const argon2 = site.argon2 ? "SYNC_FUZZ_ARGON2=1 " : ""
	const only = `${site.target}/${site.caseName}/${site.index}`
	return `${argon2}SYNC_FUZZ_SEED=${shellQuote(site.seed)} SYNC_FUZZ_ONLY=${shellQuote(only)} bun run fuzz`
}

export type FailureSite = {
	readonly target: Target
	readonly seed: Seed
	readonly index: number
	readonly config: Config
	readonly mutant: Mutant
	readonly verdict: Verdict
	readonly failure: Failure
}

/** Prints one failure as a JSON line and its reproduce command, and appends the line to the report file. */
export function reportFailure(site: FailureSite): void {
	const record = {
		target: site.target.name,
		case: site.seed.name,
		index: site.index,
		seed: site.config.seed,
		ops: site.mutant.ops,
		class: site.verdict,
		oracle: site.failure.oracle,
		expected: site.failure.expected,
		got: site.failure.got,
	}
	const line = JSON.stringify(record)
	console.log(line)
	const reproduce = reproduceOf({
		target: site.target.name,
		caseName: site.seed.name,
		index: site.index,
		seed: site.config.seed,
		argon2: site.target.argon2 === true,
	})
	console.log(`reproduce: ${reproduce}`)
	if (site.config.report !== undefined) appendFileSync(site.config.report, `${line}\n`)
}

/** Prints one mutant in full, for a reproduction run: the original, the mutant, its operators and its answer. */
export function printMutant(site: Omit<FailureSite, "failure"> & { readonly run: Run }): void {
	const spec = site.target.spec
	console.log(`original: ${JSON.stringify(printable(site.seed.input, spec))}`)
	console.log(`mutant: ${JSON.stringify(printable(site.mutant.input, spec))}`)
	console.log(`ops: ${site.mutant.ops.join(", ") || "(none)"} class=${site.verdict}`)
	console.log(
		`answer: ${site.run.thrown === undefined ? canon(site.run.answer) : `thrown ${String(site.run.thrown)}`}`,
	)
}
