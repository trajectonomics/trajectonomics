import { existsSync, mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

/** This package's directory, and the repository root above it. */
export const PACKAGE: string = resolve(import.meta.dir, "..")
const REPO = resolve(PACKAGE, "..", "..")
const APP = join(REPO, "apps", "openjot", "src-tauri")

/** This process's environment, with `extra` set over it. Undefined values are left out. */
export function envWith(extra: Record<string, string>): Record<string, string> {
	const env: Record<string, string> = {}
	for (const [name, value] of Object.entries(process.env)) {
		if (value !== undefined) env[name] = value
	}
	return { ...env, ...extra }
}

/** Runs a command with its output shown, and returns its exit code. */
export async function run(
	command: readonly string[],
	cwd: string,
	env: Record<string, string>,
): Promise<number> {
	const proc = Bun.spawn([...command], { cwd, env, stdout: "inherit", stderr: "inherit" })
	return proc.exited
}

/** Runs the turbo build of one package from the repo root, and returns its exit code. */
function turboBuild(filter: string): Promise<number> {
	return run(
		[process.execPath, "x", "turbo", "run", "build", `--filter=${filter}`, "--concurrency=2"],
		REPO,
		envWith({}),
	)
}

/** The relay imports sync-core's `dist`, so the journeys build it first. */
export function buildSyncCore(): Promise<number> {
	if (process.env["SYNC_E2E_SKIP_BUILD"] === "1") return Promise.resolve(0)
	return turboBuild("@trajectonomics/sync-core")
}

/** The cargo to run: `$CARGO`, else the rustup install, else whatever is on `PATH`. */
function cargo(): string {
	const given = process.env["CARGO"]
	if (given !== undefined && given !== "") return given
	const rustup = join(homedir(), ".cargo", "bin", "cargo")
	return existsSync(rustup) ? rustup : "cargo"
}

/** The `sync-phone` binary: `SYNC_PHONE_BIN` when it is set, else built from the app's crate. */
export async function phoneBinary(): Promise<
	{ readonly path: string } | { readonly exit: number }
> {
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

/**
 * The `openretire` binary: `OPENRETIRE_BIN` when it is set, else built from the CLI package (skipped
 * under `SYNC_E2E_SKIP_BUILD=1`, reusing the existing build). Its path is `apps/cli/dist/traj`.
 */
export async function cliBinary(): Promise<{ readonly path: string } | { readonly exit: number }> {
	const given = process.env["OPENRETIRE_BIN"]
	if (given !== undefined && given !== "") return { path: resolve(given) }
	const path = join(REPO, "apps", "cli", "dist", "traj")
	if (process.env["SYNC_E2E_SKIP_BUILD"] === "1") return { path }
	const built = await turboBuild("@trajectonomics/cli")
	return built === 0 ? { path } : { exit: built }
}
