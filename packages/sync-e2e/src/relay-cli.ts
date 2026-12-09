import { track, untrack } from "./children"
import { type LogBuffer, RELAY_CLI, type RelaySettings, relayEnv } from "./relay-env"

/**
 * Runs `cli.ts` with `args` against the relay's data directory, and returns its trimmed stdout. Its
 * output joins `logs`, and a non-zero exit throws with that output.
 */
export async function runRelayCli(
	settings: RelaySettings,
	args: readonly string[],
	logs: LogBuffer,
): Promise<string> {
	const proc = Bun.spawn([process.execPath, RELAY_CLI, ...args], {
		env: relayEnv(process.env, settings),
		stdout: "pipe",
		stderr: "pipe",
	})
	track(proc)
	const [out, err] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
	])
	const code = await proc.exited
	untrack(proc)
	logs.append(out + err)
	if (code !== 0) throw new Error(`relay ${args[0] ?? ""} exited ${code}: ${(out + err).trim()}`)
	return out.trim()
}
