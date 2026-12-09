import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { buildArtifact } from "../compiled-artifact-test-support"
import { makeTempDir } from "../temp-dir"
import { startTestIssuer, type TestIssuer } from "./relay/test-issuer"
import { startTestRelay, type TestRelay } from "./relay/test-relay"

/** A sync password that passes `checkPassword` (ADR-0095 §2). It guards nothing: a test relay is a scratch one. */
export const PASSWORD = "marble quilt fennel orbit sawdust"

/** One run of the built `traj`: its exit code and both streams. */
export type Run = { code: number; out: string; err: string }

/** A device's environment: its own data directory, its own account's sign-in, and no telemetry (AGENTS.md rule 7). */
export type Env = Record<string, string>

/** The built `traj`, a platform relay and the test issuer its devices sign in to: what a sharing journey runs against. */
export type Rig = { readonly bin: string; readonly relay: TestRelay; readonly issuer: TestIssuer }

/** Builds `traj`, and starts a platform relay that trusts a test issuer. */
export async function startRig(): Promise<Rig> {
	const bin = (await buildArtifact()).path
	const issuer = await startTestIssuer()
	const relay = await startTestRelay({
		platform: { issuer: issuer.origin, audience: issuer.audience },
	})
	return { bin, relay, issuer }
}

/** Stops the rig's relay and issuer. */
export async function stopRig(rig: Rig): Promise<void> {
	await rig.relay.stop()
	await rig.issuer.stop()
}

/** A device's environment, signed in as `name`'s own account. */
export async function deviceOf(rig: Rig, name: string): Promise<Env> {
	return {
		HOME: makeTempDir("traj-share-home-"),
		TRAJ_HOME: join(makeTempDir("traj-share-data-"), name),
		DO_NOT_TRACK: "1",
		TRAJ_SYNC_TOKEN: await rig.issuer.mint(name),
	}
}

/** A device with its own ledger and account, set up for sync on the rig's relay. */
export async function setUpDevice(rig: Rig, name: string): Promise<Env> {
	const env = await deviceOf(rig, name)
	okOut(await traj(rig, env, ["init"]), `init ${name}`)
	jsonOf(
		await traj(rig, env, ["sync", "init", "--relay", rig.relay.origin, "--json"], PASSWORD),
		`sync init ${name}`,
	)
	return env
}

/** Runs the built `traj` with `args`, with `stdin` when a secret or a link is read from it. */
export async function traj(
	rig: Rig,
	env: Env,
	args: readonly string[],
	stdin?: string,
): Promise<Run> {
	const child = Bun.spawn([rig.bin, ...args], {
		env,
		stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
		stdout: "pipe",
		stderr: "pipe",
	})
	const [out, err, code] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	])
	return { code, out, err }
}

/** The run's stdout as the JSON the command printed, when it exited 0; otherwise the test fails with the run's own error text. */
export function jsonOf<T = unknown>(run: Run, what: string): T {
	if (run.code !== 0) throw new Error(`${what} exited ${run.code}: ${run.err || run.out}`)
	return JSON.parse(run.out) as T
}

/** The run's stdout when it exited 0; otherwise the test fails with the run's own error text. */
export function okOut(run: Run, what: string): string {
	if (run.code !== 0) throw new Error(`${what} exited ${run.code}: ${run.err || run.out}`)
	return run.out
}

/** The JSON Lines export of one device's ledger, read back from the directory `export` wrote. */
export async function exportOf(rig: Rig, env: Env, name: string): Promise<string> {
	const dir = join(makeTempDir("traj-share-export-"), name)
	okOut(await traj(rig, env, ["export", "--out", dir]), `export ${name}`)
	return readFileSync(join(dir, "traj.jsonl"), "utf8")
}

/**
 * How often each needle's UTF-8 bytes occur across every file in the relay's data directory: the SQLite database, its WAL
 * (where a running relay's writes sit) and its shared memory. A plaintext check reads all three, or it proves nothing.
 */
export function relayCounts(rig: Rig, needles: readonly string[]): number[] {
	const files = readdirSync(rig.relay.dataDir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => readFileSync(join(entry.parentPath, entry.name)))
	return needles.map((needle) => {
		const bytes = Buffer.from(needle, "utf8")
		let count = 0
		for (const file of files) {
			for (let at = file.indexOf(bytes); at !== -1; at = file.indexOf(bytes, at + 1)) count++
		}
		return count
	})
}
