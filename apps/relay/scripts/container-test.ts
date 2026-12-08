// Proves the relay's image end to end: it refuses to start without a token, it serves the two-device
// flow through a published port, and a clean stop leaves an encrypted data directory behind.
// Run from apps/relay with `bun run container-test`; `--no-build` reuses an image already built.
import { randomBytes } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { runTwoClients } from "../src/bun/test-flow"
import { answersOk, docker, waitFor } from "./container-docker"
import {
	buildImage,
	checkStopped,
	IMAGE,
	ok,
	refusesWithoutToken,
	requireImage,
	scanDataDir,
} from "./container-steps"

const PORT = 8787

/** The data directory: a scratch directory under `$RUNNER_TEMP` in CI, else under `~/.cache`. */
function makeDataDir(): string {
	const base = process.env["RUNNER_TEMP"] ?? join(homedir(), ".cache")
	mkdirSync(base, { recursive: true })
	return mkdtempSync(join(base, "relay-container-"))
}

/** Starts the container as this user, on a random loopback port, and returns the base URL. */
async function startContainer(name: string, dir: string, token: string): Promise<string> {
	const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`
	const run = await docker(
		[
			"run",
			"-d",
			"--name",
			name,
			"--user",
			user,
			"-p",
			`127.0.0.1::${PORT}`,
			"-v",
			`${dir}:/data`,
			"-e",
			"RELAY_TOKEN",
			IMAGE,
		],
		{ env: { RELAY_TOKEN: token } },
	)
	if (run.code !== 0) throw new Error(`docker run failed: ${run.err}`)
	const port = /:(\d+)/.exec((await docker(["port", name, String(PORT)])).out)
	if (port === null) throw new Error(`no published port for ${name}`)
	return `http://127.0.0.1:${port[1]}`
}

async function stopAndCheck(name: string, dir: string): Promise<void> {
	const stop = await docker(["stop", name])
	if (stop.code !== 0) throw new Error(`docker stop failed: ${stop.err}`)
	const exit = (await docker(["inspect", "--format", "{{.State.ExitCode}}", name])).out
	if (exit !== "0") throw new Error(`the relay exited ${exit} on SIGTERM, not 0`)
	checkStopped(dir)
}

async function runFlow(name: string, dir: string, token: string): Promise<void> {
	const base = await startContainer(name, dir, token)
	await waitFor("/healthz", 30, () => answersOk(`${base}/healthz`))
	ok(`/healthz answers at ${base}`)
	await waitFor("the container's health status", 60, async () => {
		const status = await docker(["inspect", "--format", "{{.State.Health.Status}}", name])
		return status.out === "healthy"
	})
	ok("the container reports healthy")
	const { firstCiphertext } = await runTwoClients(base, token)
	ok("two devices shared an encrypted space through the container")
	await stopAndCheck(name, dir)
	scanDataDir(dir, firstCiphertext)
}

async function main(): Promise<void> {
	if (process.argv.includes("--no-build")) await requireImage()
	else await buildImage()
	await refusesWithoutToken()
	const dir = makeDataDir()
	const name = `relay-container-test-${randomBytes(4).toString("hex")}`
	const token = randomBytes(24).toString("hex")
	try {
		await runFlow(name, dir, token)
	} catch (error) {
		const logs = await docker(["logs", name])
		console.error(`container logs:\n${logs.out}\n${logs.err}`)
		throw error
	} finally {
		await docker(["rm", "-f", name])
		rmSync(dir, { recursive: true, force: true })
	}
}

try {
	await main()
} catch (error) {
	console.error(`container-test: ${error instanceof Error ? error.message : String(error)}`)
	process.exitCode = 1
}
