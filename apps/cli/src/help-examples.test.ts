import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Group, Leaf } from "./command"
import { root } from "./commands"
import { dashboardDeps } from "./dashboard/deps"
import { dashboardLeaf } from "./dashboard/leaf"
import { startStubIntake } from "./feedback/stub"
import { DEFAULT_SETUP, EXPECTED_EXIT, SETUP, type Setup, STDIN } from "./help-examples-setup"
import { SCRATCH_HOME } from "./help-examples-sync"
import { fixtureHome } from "./ledger-fixture"
import { projectionHome } from "./projection/testing"
import { ledgerHome } from "./store/testing"
import { startTestRelay, type TestRelay } from "./sync/relay/test-relay"
import { makeTempDir } from "./temp-dir"
import { capture } from "./test-support"
import { leavesOf } from "./tree"

/**
 * The real tree (ADR-0043), with the Dashboard's wait swapped for an immediate stop: it serves,
 * then returns, so its example runs without blocking.
 */
const CLI: Group = {
	...root,
	children: root.children.map((node) =>
		node.name === "dashboard"
			? dashboardLeaf({ ...dashboardDeps, untilStopped: async () => {} })
			: node,
	),
}

/**
 * The one local intake every feedback example posts to, so no example reaches the real service.
 * Each leaf starts from a fresh counter, which makes a setup's first receipt id repeatable.
 */
const intake = startStubIntake()
afterAll(() => intake.close())

/**
 * The words of a command line as a shell splits them: on whitespace, except inside quotes. A 'single
 * quoted' span is literal, and a "double quoted" span drops its quotes and keeps a single quote as a
 * plain character. A backslash escape is not supported, because an example never needs one.
 */
function words(command: string): string[] {
	const found = command.match(/(?:[^\s'"]|'[^']*'|"[^"]*")+/g) ?? []
	return found.map((word) => word.replaceAll(/'([^']*)'|"([^"]*)"/g, "$1$2"))
}

/** A shell's view of a command line: leading NAME=value pairs, then the words after `traj`. */
function parse(command: string): { env: Record<string, string>; argv: string[] } {
	if (/[|<>;&`$()]/.test(command)) {
		throw new Error(`not a plain command line, so it cannot run as printed: ${command}`)
	}
	const parts = words(command)
	const env: Record<string, string> = {}
	while (parts.length > 0 && /^[A-Z_][A-Z0-9_]*=/.test(parts[0]!)) {
		const [name, ...value] = parts.shift()!.split("=")
		env[name!] = value.join("=")
	}
	if (parts.shift() !== "openretire")
		throw new Error(`an example starts with openretire: ${command}`)
	return { env, argv: parts }
}

/** Unquoted `~` expands to the user's home, as the shell would before the CLI sees the word. */
function expandHome(word: string, home: string): string {
	if (word === "~") return home
	return word.startsWith("~/") ? join(home, word.slice(2)) : word
}

/** Copies the declared starting ledger into the data directory. */
async function seed(ledger: Setup["ledger"] = DEFAULT_SETUP.ledger, into: string): Promise<void> {
	const source =
		ledger === "none"
			? undefined
			: ledger === "empty"
				? ledgerHome()
				: ledger === "fixture"
					? fixtureHome()
					: await projectionHome()
	if (source !== undefined) cpSync(source, into, { recursive: true })
}

/** Runs one example as the shell would: its env, its words and its stdin, then its exit code. */
async function runExample(
	example: Leaf["examples"][number],
	env: Record<string, string>,
	user: string,
): Promise<void> {
	const parsed = parse(example.command)
	const own = Object.fromEntries(
		Object.entries(parsed.env).map(([name, value]) => [name, expandHome(value, user)]),
	)
	const argv = parsed.argv.map((word) => expandHome(word, user))
	const stdin = STDIN[example.command]
	if (argv.includes("-") && stdin === undefined) {
		throw new Error(`${example.command} reads stdin, so it needs a declared STDIN`)
	}
	const res = await capture(argv, { ...env, ...own }, CLI, stdin)
	const want = EXPECTED_EXIT[example.command] ?? 0
	if (res.code !== want) {
		throw new Error(
			`${example.command}\nexpected exit ${want}, got ${res.code}\n${res.err || res.out}`,
		)
	}
}

/** A step's variables over the leaf's, with the scratch placeholder replaced by the leaf's scratch data directory. */
function stepEnv(
	own: Readonly<Record<string, string>> | undefined,
	env: Record<string, string>,
	scratch: string,
): Record<string, string> {
	const placed = Object.entries(own ?? {}).map(([name, value]) => [
		name,
		value.replaceAll(SCRATCH_HOME, scratch),
	])
	return { ...env, ...Object.fromEntries(placed) }
}

/**
 * Seeds the data directory, writes the setup's files, then runs its steps; each step must exit 0. A step
 * is an argv, or an argv with the stdin and variables it runs with.
 */
async function prepare(
	setup: Setup,
	env: Record<string, string>,
	user: string,
	scratch: string,
): Promise<void> {
	await seed(setup.ledger, env["TRAJ_HOME"]!)
	for (const [name, text] of Object.entries(setup.files ?? {})) writeFileSync(name, text)
	for (const node of setup.steps ?? []) {
		const step = "argv" in node ? node : { argv: node }
		const argv = step.argv.map((word) => expandHome(word, user))
		const res = await capture(argv, stepEnv(step.env, env, scratch), CLI, step.stdin)
		if (res.code !== 0) throw new Error(`setup "openretire ${argv.join(" ")}" failed:\n${res.err}`)
	}
}

/** Runs one leaf's examples in order, in its own data directory and working directory. */
async function runExamples(path: string, leaf: Leaf): Promise<void> {
	const work = makeTempDir("traj-help-examples-")
	const user = join(work, "user")
	const cwd = join(work, "cwd")
	const scratch = join(work, "scratch")
	const original = process.cwd()
	mkdirSync(user)
	mkdirSync(cwd)
	mkdirSync(scratch)
	const setup = SETUP[path] ?? DEFAULT_SETUP
	let relay: TestRelay | undefined
	try {
		// A relay is per leaf: `sync init` on a relay with an account already is refused (ADR-0095 §2).
		relay = setup.relay === "fresh" ? await startTestRelay() : undefined
		// The config directory moves into the temporary user too, so `traj telemetry` never writes a real one.
		const env: Record<string, string> = {
			HOME: user,
			TRAJ_HOME: join(user, ".traj"),
			TRAJ_INTAKE_URL: intake.url,
			XDG_CONFIG_HOME: join(user, ".config"),
			APPDATA: join(user, "AppData", "Roaming"),
			...(relay === undefined ? {} : { TRAJ_SYNC_URL: relay.origin }),
		}
		process.chdir(cwd)
		await prepare(setup, env, user, scratch)
		for (const example of leaf.examples) await runExample(example, env, user)
	} finally {
		process.chdir(original)
		await relay?.stop()
		rmSync(work, { recursive: true, force: true })
	}
}

describe("help examples are part of the CLI contract", () => {
	beforeEach(() => intake.reset())
	for (const { path, leaf } of leavesOf(root)) {
		const name = path.join(" ")
		it(`runs every example of openretire ${name} and each exits as documented`, async () => {
			expect(leaf.examples.length).toBeGreaterThan(0)
			await runExamples(name, leaf)
		}, 120_000)
	}
})
