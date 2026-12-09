import { relative, resolve, sep } from "node:path"
import { track, untrack } from "./children"
import { tempBase } from "./temp"

/** What one `openretire` run gave: its exit code and both streams. */
export type CliRunResult = {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

/** One CLI device's directories: its scratch `HOME` and its `TRAJ_HOME` ledger directory. */
export type CliDevice = { readonly home: string; readonly trajHome: string }

/** A CLI command that runs longer than this is killed: a run waits at most 30 s on each relay call. */
const CLI_TIMEOUT_MS = 180_000

const LOOPBACK = "127.0.0.1,localhost"

/**
 * A CLI device's environment: a whitelist, never inherited whole. Only `PATH` comes from the parent,
 * so no stray `TRAJ_*` (a relay URL, a format, a token) from a developer's shell can reach a run.
 * Every proxy variable points at the sink, as for a phone, so traffic anywhere but the relay is
 * caught there; loopback is excluded, so the CLI reaches its own relay proxy directly. The token is
 * present only when a run asks for it: later commands use the token `join` stored in `keys.json`.
 */
export function cliEnv(
	device: CliDevice,
	sinkUrl: string,
	token?: string,
	parent: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
	assertTrajHome(device.trajHome)
	const env: Record<string, string> = {
		PATH: parent["PATH"] ?? "",
		HOME: device.home,
		TRAJ_HOME: device.trajHome,
		DO_NOT_TRACK: "1",
		NO_PROXY: LOOPBACK,
		no_proxy: LOOPBACK,
	}
	for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]) {
		env[name] = sinkUrl
		env[name.toLowerCase()] = sinkUrl
	}
	if (token !== undefined) env["TRAJ_SYNC_TOKEN"] = token
	return env
}

/**
 * Refuses a `TRAJ_HOME` that is empty or outside the harness's own scratch. An empty value falls
 * back to `~/.traj` in the CLI (`data-directory.ts`), which would sync the owner's real ledger.
 */
function assertTrajHome(trajHome: string): void {
	if (trajHome === "") throw new Error("TRAJ_HOME is empty: the CLI would fall back to ~/.traj")
	const base = resolve(tempBase())
	const rel = relative(base, resolve(trajHome))
	if (rel === ".." || rel.startsWith(`..${sep}`))
		throw new Error(`TRAJ_HOME ${trajHome} is outside the harness scratch ${base}`)
}

/**
 * Runs `openretire <args> --json`, feeding `stdin` when given. Killed after `CLI_TIMEOUT_MS`,
 * like a phone run (`phone-run.ts`).
 */
export async function runCli(
	bin: string,
	args: readonly string[],
	opts: { readonly env: Record<string, string>; readonly stdin?: string },
): Promise<CliRunResult> {
	const proc = Bun.spawn([bin, ...args, "--json"], {
		stdin: opts.stdin === undefined ? "ignore" : new TextEncoder().encode(opts.stdin),
		stdout: "pipe",
		stderr: "pipe",
		env: opts.env,
		timeout: CLI_TIMEOUT_MS,
	})
	track(proc)
	try {
		const [stdout, stderr, exit] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		])
		return { exit, stdout, stderr }
	} finally {
		untrack(proc)
	}
}
