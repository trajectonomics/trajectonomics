import { track, untrack } from "./children"
import { inheritedEnv } from "./env"

/** What one `sync-phone` run gave: its exit code, its one-line reply if it gave one, and its stderr. */
export type RunResult = {
	readonly exit: number
	readonly reply: Record<string, unknown> | undefined
	readonly stderr: string
}

const LOOPBACK = "127.0.0.1,localhost"

/**
 * A phone's environment. Every proxy variable points at the sink, so a request to anywhere but the
 * relay is caught there. Loopback is excluded, so the phone reaches its own relay proxy directly.
 */
export function phoneEnv(
	parent: Readonly<Record<string, string | undefined>>,
	sinkUrl: string,
): Record<string, string> {
	const env = inheritedEnv(parent)
	for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]) {
		env[name] = sinkUrl
		env[name.toLowerCase()] = sinkUrl
	}
	env["NO_PROXY"] = LOOPBACK
	env["no_proxy"] = LOOPBACK
	return env
}

/** A phone command that runs longer than this is killed: a run waits at most 30 s on each relay call. */
const PHONE_TIMEOUT_MS = 180_000

/** Runs `sync-phone <dir> <command>` with `input` as its one JSON object on stdin. It is killed after `PHONE_TIMEOUT_MS`. */
export async function runPhone(
	bin: string,
	dir: string,
	command: string,
	input: unknown,
	env: Record<string, string>,
): Promise<RunResult> {
	const proc = Bun.spawn([bin, dir, command], {
		stdin: new TextEncoder().encode(JSON.stringify(input)),
		stdout: "pipe",
		stderr: "pipe",
		env,
		timeout: PHONE_TIMEOUT_MS,
	})
	track(proc)
	try {
		const [stdout, stderr, exit] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		])
		return { exit, reply: replyOf(stdout), stderr }
	} finally {
		untrack(proc)
	}
}

/** The reply's JSON object, or nothing when stdout is not one. */
export function replyOf(stdout: string): Record<string, unknown> | undefined {
	try {
		const value: unknown = JSON.parse(stdout.trim())
		return isRecord(value) ? value : undefined
	} catch {
		return undefined
	}
}

/** Whether a value is a plain JSON object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
