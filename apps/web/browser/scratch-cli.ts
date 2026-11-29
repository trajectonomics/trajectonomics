// Resolves the `traj` executable for the editable scratch Dashboard: uses the compiled workspace binary
// when it exists and is newer than every file in `apps/cli/src`, otherwise writes a wrapper over source.
import { execFile } from "node:child_process"
import { existsSync, readdirSync, statSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const run = promisify(execFile)

/** Where the scratch server leaves the ledger path, so a writer check can read the ledger back with traj. */
const INFO = fileURLToPath(new URL("../screenshots/scratch-ledger.json", import.meta.url))

export interface ScratchLedger {
	readonly scratch: string
	readonly home: string
	/** The executable the server itself used, so a Playwright test never rebuilds its wrapper under Node. */
	readonly traj: string
}

/** Leaves the scratch paths for the writer checks: `screenshots/` is ignored by git. */
export async function writeScratchLedger(info: ScratchLedger): Promise<void> {
	await mkdir(dirname(INFO), { recursive: true })
	await writeFile(INFO, JSON.stringify(info))
}

/** Reads the paths the running scratch server left. */
export async function readScratchLedger(): Promise<ScratchLedger> {
	return JSON.parse(await readFile(INFO, "utf8")) as ScratchLedger
}

/** Runs a read on the scratch ledger from a Playwright test, which runs under Node rather than Bun. */
export async function scratchTraj(
	binary: string,
	home: string,
	command: readonly string[],
): Promise<unknown> {
	const { stdout } = await run(binary, [...command, "--json"], {
		env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
		maxBuffer: 8 * 1024 * 1024,
	})
	return JSON.parse(stdout)
}

const CLI_SRC_DIR = fileURLToPath(new URL("../../cli/src", import.meta.url))
const CLI_ENTRY = join(CLI_SRC_DIR, "index.ts")
const COMPILED_CLI = fileURLToPath(new URL("../../cli/dist/traj", import.meta.url))

function newestMtimeMs(dir: string): number {
	let newest = 0
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name)
		if (entry.isDirectory()) {
			newest = Math.max(newest, newestMtimeMs(full))
		} else if (!entry.name.endsWith(".test.ts")) {
			newest = Math.max(newest, statSync(full).mtimeMs)
		}
	}
	return newest
}

/** Returns the fresh compiled `traj` binary if up to date, else a wrapper over the CLI source. */
export async function resolveScratchTraj(scratch: string): Promise<string> {
	if (existsSync(COMPILED_CLI) && statSync(COMPILED_CLI).mtimeMs >= newestMtimeMs(CLI_SRC_DIR)) {
		return COMPILED_CLI
	}
	const wrapper = join(scratch, "traj")
	await writeFile(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${CLI_ENTRY}" "$@"\n`, {
		mode: 0o755,
	})
	return wrapper
}
