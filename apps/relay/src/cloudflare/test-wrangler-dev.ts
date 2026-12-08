import { type ChildProcess, spawn } from "node:child_process"
import { makeTempDir } from "../bun/test-temp"
import { freePort, varArgs, wranglerBin } from "./test-wrangler-spawn"

/**
 * Starts `wrangler dev` for tests. Wrangler runs under Node, since Bun's `fetch` can't drive it. Its state goes
 * to a scratch directory, and it is killed with its process group, so workerd does not outlive the test.
 */

const READY = /Ready on /
const READY_TIMEOUT_MS = 90_000

export type WranglerDev = {
	/** The base URL the worker answers on. */
	readonly url: string
	/** The line wrangler printed when it was ready. */
	readonly readyLine: string
	/** Everything wrangler and the worker have printed so far, for a failing test to show. */
	readonly output: () => string
	stop(): void
}

export type WranglerOptions = {
	/** The config that serves HTTP: the first one wrangler is given. */
	readonly config: string
	/** More configs run in the same `wrangler dev`, so their workers bind to each other (no HTTP of their own). */
	readonly extraConfigs?: readonly string[]
	/** `--var` overrides, as `NAME: value` pairs. */
	readonly vars?: Readonly<Record<string, string>>
	/** Polled after wrangler is ready; the worker is up when it resolves `true`. */
	readonly ready: (url: string) => Promise<boolean>
	/** The state directory; a test shares it with a migration applied first. A fresh one by default. */
	readonly persistTo?: string
	/** Starts wrangler with `--test-scheduled`, so the cron can be fired over HTTP. */
	readonly testScheduled?: boolean
}

export async function startWranglerDev(options: WranglerOptions): Promise<WranglerDev> {
	const port = await freePort()
	const configs = [options.config, ...(options.extraConfigs ?? [])].flatMap((config) => [
		"--config",
		config,
	])
	const args = [
		wranglerBin(),
		"dev",
		...configs,
		"--ip",
		"127.0.0.1",
		"--port",
		String(port),
		"--persist-to",
		options.persistTo ?? makeTempDir(),
		...varArgs(options.vars ?? {}),
		...(options.testScheduled === true ? ["--test-scheduled"] : []),
	]
	const child = spawn("node", args, {
		env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
		stdio: ["ignore", "pipe", "pipe"],
		detached: true,
	})
	const output = captureOutput(child)
	const url = `http://127.0.0.1:${port}`
	try {
		await waitUntil(() => output.readyLine() !== "", "wrangler's ready line", output.text)
		await waitUntil(() => options.ready(url), "the worker to answer", output.text)
	} catch (error) {
		killGroup(child)
		throw error
	}
	return { url, readyLine: output.readyLine(), output: output.text, stop: () => killGroup(child) }
}

/** Collects wrangler's output and keeps its ready line. */
function captureOutput(child: ChildProcess) {
	let text = ""
	let ready = ""
	const onData = (chunk: Buffer) => {
		text += chunk.toString()
		if (ready === "")
			ready =
				text
					.split("\n")
					.find((line) => READY.test(line))
					?.trim() ?? ""
	}
	child.stdout?.on("data", onData)
	child.stderr?.on("data", onData)
	return { text: () => text, readyLine: () => ready }
}

async function waitUntil(
	check: () => boolean | Promise<boolean>,
	what: string,
	output: () => string,
) {
	const deadline = Date.now() + READY_TIMEOUT_MS
	while (Date.now() < deadline) {
		if (await settled(check)) return
		await Bun.sleep(200)
	}
	throw new Error(`${what} was not ready in time:\n${output()}`)
}

/** A probe that throws (the worker is not up yet) counts as not ready. */
async function settled(check: () => boolean | Promise<boolean>): Promise<boolean> {
	try {
		return await check()
	} catch {
		return false
	}
}

function killGroup(child: ChildProcess): void {
	if (child.pid !== undefined) {
		try {
			process.kill(-child.pid, "SIGTERM")
		} catch {
			// The group has already exited.
		}
	}
}
