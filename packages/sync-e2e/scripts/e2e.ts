#!/usr/bin/env bun
/**
 * Runs the sync end-to-end journeys (`bun run e2e`). It builds sync-core, which the relay imports,
 * then the `sync-phone` and `openretire` binaries unless their env vars name ones, then runs the
 * chosen relay's test file with `bun test`. Its exit code is the test run's.
 */
import { existsSync } from "node:fs"
import { buildSyncCore, cliBinary, envWith, PACKAGE, phoneBinary, run } from "./e2e-binaries"

const RELAYS = ["sqlite", "durable"]
const JOURNEY_TIMEOUT_MS = "600000"

/** The relay to run: `--relay <kind>`, and `sqlite` when none is given. Undefined for an unknown kind. */
function relayOf(argv: readonly string[]): string | undefined {
	const index = argv.indexOf("--relay")
	const relay = index === -1 ? "sqlite" : argv[index + 1]
	return relay !== undefined && RELAYS.includes(relay) ? relay : undefined
}

/** The test-name filter to forward to `bun test`: `-t <name>`, like `--relay`. Absent when none is given. */
function testNameOf(argv: readonly string[]): string | undefined {
	const index = argv.indexOf("-t")
	return index === -1 ? undefined : argv[index + 1]
}

/** The test files each relay kind runs, beside the sink canary every run starts with. */
function testFiles(relay: string): string[] {
	if (relay === "durable") return ["e2e/sink.test.ts", "e2e/durable.test.ts"]
	return ["e2e/sink.test.ts", "e2e/sqlite.test.ts", "e2e/sqlite-platform.test.ts"]
}

async function main(): Promise<number> {
	const argv = process.argv.slice(2)
	const relay = relayOf(argv)
	if (relay === undefined) {
		console.error(`usage: bun run e2e [--relay ${RELAYS.join(" | ")}] [-t <name>]`)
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
	const cli = await cliBinary()
	if (!("path" in cli)) return cli.exit
	if (!existsSync(cli.path)) {
		console.error(`openretire was not built at ${cli.path}`)
		return 1
	}
	const name = testNameOf(argv)
	return run(
		[
			process.execPath,
			"test",
			"--timeout",
			JOURNEY_TIMEOUT_MS,
			...(name === undefined ? [] : ["-t", name]),
			...testFiles(relay),
		],
		PACKAGE,
		envWith({ SYNC_PHONE_BIN: phone.path, OPENRETIRE_BIN: cli.path }),
	)
}

process.exitCode = await main()
