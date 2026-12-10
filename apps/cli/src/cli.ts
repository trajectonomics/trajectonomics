import type { Context, Env, Group } from "./command"
import { root as defaultRoot } from "./commands"
import { debugDetail } from "./debug"
import { type AppError, fail, isAppError } from "./errors"
import { dispatchFailure } from "./invalid"
import { type Format, renderResult, resolveFormat } from "./render"
import { route, type Stdin } from "./route"
import { badFormat, type Ended, failureOf, namedLeaf, type Seen } from "./run-outcome"
import type { Source } from "./store/types"
import type { RenderHint } from "./table"
import type { RunRecord } from "./telemetry/event"

export interface Io {
	out: (line: string) => void
	err: (line: string) => void
	/**
	 * Told once per invocation, on every path, what ran and how it ended. It only reports: the
	 * caller decides what to do with it, and `run()` never reads anything back.
	 */
	observe?: (record: RunRecord) => void
}

async function dispatch(
	argv: string[],
	ctx: Context,
	seen: Seen,
): Promise<{ data: unknown; hint?: RenderHint; exitCode?: number | undefined } | AppError> {
	const invocation = await route(argv, ctx.root, ctx.stdin)
	if (isAppError(invocation)) return invocation
	// The leaf that actually runs, a built-in such as `help` included, is the one reported.
	seen.command = invocation.path.join(" ")
	const result = await invocation.leaf.run(invocation.input, invocation.document, ctx)
	// The dispatch step knows the leaf, so a command-raised failure follows ADR-0013's input paths.
	if (isAppError(result)) return dispatchFailure(invocation.leaf, invocation.path, result)
	// A result that breaks its own schema is a programming error: the catch makes it `internal`.
	const data = invocation.leaf.output.parse(result.data)
	const base = { data, exitCode: result.exitCode }
	return invocation.leaf.render === undefined ? base : { ...base, hint: invocation.leaf.render }
}

async function execute(
	argv: string[],
	io: Io,
	env: Env,
	root: Group,
	stdin: Stdin,
	format: Format,
	invalid: string | undefined,
	seen: Seen,
	source: Source | undefined,
): Promise<Ended> {
	try {
		if (invalid !== undefined) return badFormat(invalid, io.err)
		const afterSuccess: string[] = []
		const ctx: Context = {
			env,
			root,
			format,
			stdin,
			notify: io.err,
			afterSuccess,
			...(source === undefined ? {} : { source }),
		}
		const outcome = await dispatch(argv, ctx, seen)
		if (isAppError(outcome)) {
			debugDetail(outcome.cause, env, io.err)
			return failureOf(outcome, format, io.err, env, seen.command)
		}
		io.out(renderResult(outcome.data, format, outcome.hint))
		const exitCode = outcome.exitCode ?? 0
		// A note queued for success (ADR-0050) prints only at exit 0, never beside a finding exit.
		if (exitCode === 0) for (const line of afterSuccess) io.err(line)
		return { exitCode }
	} catch (error) {
		// The message is fixed text; only TRAJ_DEBUG adds the stack above it.
		debugDetail(error, env, io.err)
		return failureOf(fail("internal"), format, io.err)
	}
}

/**
 * Runs the CLI and returns the exit code. Never calls process.exit, so tests can drive it. `source`
 * replaces the clock and the id source a write reads; only the demo entry point passes it (ADR-0074).
 */
export async function run(
	argv: string[],
	io: Io,
	env: Env,
	root: Group = defaultRoot,
	stdin: Stdin = () => Bun.stdin.text(),
	source?: Source,
): Promise<number> {
	// The format is settled first, by a pre-scan that cannot fail, so even a malformed command
	// line is answered in the format the caller asked for.
	const choice = resolveFormat(argv, env)
	const seen: Seen = { command: namedLeaf(root, argv) }
	const ended = await execute(
		argv,
		io,
		env,
		root,
		stdin,
		choice.format,
		choice.invalid,
		seen,
		source,
	)
	io.observe?.({
		command: seen.command,
		exitCode: ended.exitCode,
		errorCode: ended.errorCode,
		format: choice.format,
	})
	return ended.exitCode
}
