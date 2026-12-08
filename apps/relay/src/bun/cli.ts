#!/usr/bin/env bun
import { backupDataDir } from "./backup"
import { configFrom, dataDirOf, type Env } from "./config"
import { restoreDataDir } from "./restore"
import { type Relay, startRelay, systemRandom } from "./server"

const USAGE = [
	"usage: bun src/bun/cli.ts [serve]",
	"       bun src/bun/cli.ts backup <file>",
	"       bun src/bun/cli.ts restore <file>",
].join("\n")

/** The exit code of a command: 0 on success, 1 on a refused start or a failed command, 2 on bad usage or config. */
export async function runCli(argv: readonly string[], env: Env): Promise<number> {
	const [command = "serve", ...args] = argv
	if (command === "serve" && args.length === 0) return serve(env)
	const [file] = args
	if (command === "backup" && args.length === 1 && file !== undefined) {
		return commandOf(
			() => backupDataDir(dataDirOf(env), file),
			() => `backup written to ${file}`,
		)
	}
	if (command === "restore" && args.length === 1 && file !== undefined) {
		return commandOf(
			() => restoreDataDir(dataDirOf(env), file, systemRandom),
			(report) =>
				`restored ${file}: ${report.spaces} spaces and ${report.accounts} accounts given new generations`,
		)
	}
	console.error(USAGE)
	return 2
}

async function serve(env: Env): Promise<number> {
	const parsed = configFrom(env)
	if (!parsed.ok) {
		for (const error of parsed.errors) console.error(`relay: ${error}`)
		return 2
	}
	let relay: Relay
	try {
		relay = await startRelay(parsed.config)
	} catch (error) {
		console.error(`relay: ${messageOf(error)}`)
		return 1
	}
	const stopped = untilSignal(relay)
	console.log(`relay listening on ${relay.url} (mode ${parsed.config.auth})`)
	return stopped
}

/** Stops cleanly on SIGINT or SIGTERM: in-flight work finishes, the database closes, and the record is written. A stop that fails exits 1. */
function untilSignal(relay: Relay): Promise<number> {
	return new Promise((resolve) => {
		const stop = () => {
			relay.stop().then(
				() => resolve(0),
				(error) => {
					console.error(`relay: stop failed: ${messageOf(error)}`)
					resolve(1)
				},
			)
		}
		process.once("SIGINT", stop)
		process.once("SIGTERM", stop)
	})
}

function commandOf<T>(run: () => T, describe: (value: T) => string): number {
	try {
		console.log(describe(run()))
		return 0
	} catch (error) {
		console.error(`relay: ${messageOf(error)}`)
		return 1
	}
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

if (import.meta.main) {
	process.exitCode = await runCli(process.argv.slice(2), process.env)
}
