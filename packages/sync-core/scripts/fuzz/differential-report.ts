import { appendFileSync } from "node:fs"
import { shellQuote } from "./report"
import { clip } from "./run"

/** Where one mutant comes from, as a reproduction names it. */
export type MutantSite = {
	readonly target: string
	readonly caseName: string
	readonly index: number
	readonly seed: string
	readonly argon2: boolean
	readonly bin: string
}

/** The shell command that reruns one mutant through the differential. */
export function reproduceOf(site: MutantSite): string {
	const argon2 = site.argon2 ? "SYNC_FUZZ_ARGON2=1 " : ""
	const only = `${site.target}/${site.caseName}/${site.index}`
	return `${argon2}SYNC_FUZZ_SEED=${shellQuote(site.seed)} SYNC_FUZZ_ONLY=${shellQuote(only)} SYNC_ORACLE_BIN=${shellQuote(site.bin)} bun run differential`
}

export type Difference = MutantSite & {
	readonly ops: readonly string[]
	/** The TypeScript answer, in full (`canon`). */
	readonly ts: string
	/** The Rust answer, in full: `canon` of the reply, or `timeout` or `exited`. */
	readonly rust: string
}

/**
 * Prints one difference as a JSON line and its `reproduce:` command, with both answers clipped. With a
 * report file, appends both lines to it, so the nightly job can upload and file them.
 */
export function reportDifference(difference: Difference, reportPath: string | undefined): void {
	const record = JSON.stringify({
		target: difference.target,
		case: difference.caseName,
		index: difference.index,
		ops: difference.ops,
		ts: clip(difference.ts),
		rust: clip(difference.rust),
	})
	const reproduce = `reproduce: ${reproduceOf(difference)}`
	console.log(record)
	console.log(reproduce)
	if (reportPath !== undefined) appendFileSync(reportPath, `${record}\n${reproduce}\n`)
}

/** Prints one named mutant in full, for a reproduction run: its request line, its operators and both answers. */
export function printNamedMutant(mutant: {
	readonly ops: readonly string[]
	readonly request: string
	readonly ts: string
	readonly rust: string
}): void {
	console.log(`request: ${mutant.request}`)
	console.log(`ops: ${mutant.ops.join(", ") || "(none)"}`)
	console.log(`ts: ${mutant.ts}`)
	console.log(`rust: ${mutant.rust}`)
}
