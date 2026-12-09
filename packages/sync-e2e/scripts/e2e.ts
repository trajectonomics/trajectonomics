#!/usr/bin/env bun
/**
 * Runs the sync end-to-end journeys (`bun run e2e`). It builds sync-core, which the relay imports,
 * then the `sync-phone` binary unless `SYNC_PHONE_BIN` names one, then runs the chosen relay's test
 * file with `bun test`. Its exit code is the test run's.
 */
import { existsSync, mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

const PACKAGE = resolve(import.meta.dir, "..")
const REPO = resolve(PACKAGE, "..", "..")
const APP = join(REPO, "apps", "openjot", "src-tauri")
const RELAYS = ["sqlite", "durable"]
const JOURNEY_TIMEOUT_MS = "600000"

/** The relay to run: `--relay <kind>`, and `sqlite` when none is given. Undefined for an unknown kind. */
function relayOf(argv: readonly string[]): string | undefined {
	const index = argv.indexOf("--relay")
	const relay = index === -1 ? "sqlite" : argv[index + 1]
	return relay !== undefined && RELAYS.includes(relay) ? relay : undefined
}

/** This process's environment, with `extra` set over it. Undefined values are left out. */
function envWith(extra: Record<string, string>): Record<string, string> {
	const env: Record<string, string> = {}
	for (const [name, value] of Object.entries(process.env)) {
		if (value !== undefined) env[name] = value
	}
	return { ...env, ...extra }
}

/** Runs a command with its output shown, and returns its exit code. */
async function run(
	command: readonly string[],
	cwd: string,
	env: Record<string, string>,
): Promise<number> {
	const proc = Bun.spawn([...command], { cwd, env, stdout: "inherit", stderr: "inherit" })
	return proc.exited
}

/** The relay imports sync-core's `dist`, so the journeys build it first. */
function buildSyncCore(): Promise<number> {
	if (process.env["SYNC_E2E_SKIP_BUILD"] === "1") return Promise.resolve(0)
	return run(
		[
			process.execPath,
			"x",
			"turbo",
			"run",
			"build",
			"--filter=@trajectonomics/sync-core",
			"--concurrency=2",
		],
		REPO,
		envWith({}),
	)
}

/** The cargo to run: `$CARGO`, else the rustup install, else whatever is on `PATH`. */
function cargo(): string {
	const given = process.env["CARGO"]
	if (given !== undefined && given !== "") return given
	const rustup = join(homedir(), ".cargo", "bin", "cargo")
	return existsSync(rustup) ? rustup : "cargo"
}

/** The `sync-phone` binary: `SYNC_PHONE_BIN` when it is set, else built from the app's crate. */
async function phoneBinary(): Promise<{ readonly path: string } | { readonly exit: number }> {
	const given = process.env["SYNC_PHONE_BIN"]
	if (given !== undefined && given !== "") return { path: resolve(given) }
	mkdirSync(join(REPO, "apps", "openjot", "build"), { recursive: true })
	const built = await run(
		[cargo(), "build", "--features", "sync-harness", "--bin", "sync-phone"],
		APP,
		envWith({}),
	)
	if (built !== 0) return { exit: built }
	const target = process.env["CARGO_TARGET_DIR"]
	const targetDir =
		target === undefined || target === "" ? join(APP, "target") : resolve(APP, target)
	return { path: join(targetDir, "debug", "sync-phone") }
}

/** The test files each relay kind runs, beside the sink canary every run starts with. */
function testFiles(relay: string): string[] {
	if (relay === "durable") return ["e2e/sink.test.ts", "e2e/durable.test.ts"]
	return ["e2e/sink.test.ts", "e2e/sqlite.test.ts", "e2e/sqlite-platform.test.ts"]
}

async function main(): Promise<number> {
	const relay = relayOf(process.argv.slice(2))
	if (relay === undefined) {
		console.error(`usage: bun run e2e [--relay ${RELAYS.join(" | ")}]`)
		return 2
	}
	if (relay === "durable" && Bun.which("node") === null) {
		console.error("the durable relay runs `wrangler dev` under Node, and `node` is not on PATH")
		return 1
	}
	const core = await buildSyncCore()
	if (core !== 0) return core
	const phone = await phoneBinary()
	if (!("path" in phone)) return phone.exit
	if (!existsSync(phone.path)) {
		console.error(`sync-phone was not built at ${phone.path}`)
		return 1
	}
	return run(
		[process.execPath, "test", "--timeout", JOURNEY_TIMEOUT_MS, ...testFiles(relay)],
		PACKAGE,
		envWith({ SYNC_PHONE_BIN: phone.path }),
	)
}

process.exitCode = await main()
