import { readFileSync, writeFileSync } from "node:fs"
import { type Options, parseArgs, USAGE } from "./cli-args"
import type { Event } from "./events"
import { runSeed, runTrace } from "./run"
import { shrinkTrace } from "./shrink"
import type { Bug, RunResult, Trace } from "./types"

function rerunOf(seed: number, ticks: number, bug: Bug | undefined): string {
	return `bun run sim --seed ${seed} --ticks ${ticks}${bug === undefined ? "" : ` --bug ${bug}`}`
}

function report(result: RunResult, seed: number, ticks: number, bug: Bug | undefined): void {
	for (const failure of result.failures) {
		console.log(`SEED=${seed} TICKS=${ticks} FAIL ${failure.kind}: ${failure.detail}`)
	}
	if (!result.ok) console.log(`  rerun: ${rerunOf(seed, ticks, bug)}`)
}

function printTrace(events: readonly Event[]): void {
	for (const event of events) console.log(`${event.tick} ${event.kind} ${JSON.stringify(event)}`)
}

/**
 * Shrinks the trace to its smallest form that still fails with `kind` (by default the run's first
 * failure). The file keeps `expect`, so a scenario replays with the failure it was saved for.
 */
function shrinkAndWrite(
	result: RunResult,
	out: string | undefined,
	chosen: string | undefined,
): void {
	const kind = chosen ?? result.failures[0]?.kind
	if (kind === undefined) {
		console.log("nothing to shrink: the run passed")
		return
	}
	const minimal = shrinkTrace(result.trace, kind)
	const text = `${JSON.stringify({ ...minimal, expect: [kind] }, null, 2)}\n`
	if (out === undefined) console.log(text)
	else writeFileSync(out, text)
	console.log(`shrunk ${result.trace.events.length} events to ${minimal.events.length} (${kind})`)
}

function runOne(options: Options, seed: number): RunResult {
	const result = runSeed(seed, options.ticks, options.bug)
	report(result, seed, options.ticks, options.bug)
	if (options.trace) printTrace(result.trace.events)
	if (options.shrink) shrinkAndWrite(result, options.out, options.kind)
	return result
}

function runRange(options: Options, from: number, to: number): number {
	let failed = 0
	for (let seed = from; seed <= to; seed++) {
		const result = runSeed(seed, options.ticks, options.bug)
		if (!result.ok) {
			failed += 1
			report(result, seed, options.ticks, options.bug)
		}
	}
	console.log(
		`seeds ${from}..${to} ticks ${options.ticks}: ${to - from + 1 - failed} ok, ${failed} failed`,
	)
	return failed
}

/** Replays a saved trace. A trace with `expect` passes when every kind it names fails, as recorded. */
function replay(file: string): number {
	const trace = JSON.parse(readFileSync(file, "utf8")) as Trace & {
		readonly expect?: readonly string[]
	}
	const result = runTrace(trace)
	for (const failure of result.failures) console.log(`FAIL ${failure.kind}: ${failure.detail}`)
	const expect = trace.expect ?? []
	const kinds = new Set(result.failures.map((failure) => failure.kind))
	const passes = expect.length === 0 ? result.ok : expect.every((kind) => kinds.has(kind))
	console.log(
		`replayed ${file}: ${result.trace.events.length} events, ${result.failures.length} failures`,
	)
	return passes ? 0 : 1
}

function main(): number {
	const options = parseArgs(process.argv.slice(2))
	if (options.replay !== undefined) return replay(options.replay)
	if (options.seeds !== undefined)
		return runRange(options, options.seeds[0], options.seeds[1]) > 0 ? 1 : 0
	if (options.seed !== undefined) return runOne(options, options.seed).ok ? 0 : 1
	console.log(USAGE)
	return 2
}

process.exitCode = main()
