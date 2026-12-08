import { resolve } from "node:path"
import { makeTempDir } from "../../temp-dir"

/** The repository's own relay server (`apps/relay`), which the tests run as a separate process. */
const RELAY_CLI = resolve(import.meta.dir, "../../../../relay/src/bun/cli.ts")

/** The line the relay prints once it listens, with its origin. */
const LISTENING = /relay listening on (http:\/\/\S+)/

/** How long a relay may take to start listening before the test gives up on it. */
const START_TIMEOUT_MS = 30_000

/** How long a stopped relay may take to exit on SIGTERM before it is killed. */
const STOP_GRACE_MS = 5_000

export type TestRelay = {
	/** The origin the relay listens on, such as `http://127.0.0.1:49152`. */
	readonly origin: string
	/** Stops the relay process and waits for it to exit. Safe to call more than once. */
	readonly stop: () => Promise<void>
}

type Child = Bun.Subprocess<"ignore", "pipe", "pipe">

/**
 * Starts the repository's relay as a child process on a free loopback port, over a scratch data
 * directory, and resolves once it prints its origin. A `token` makes it require that bearer token on every
 * request. The child gets only the variables this helper sets, so the developer's `RELAY_*` settings cannot
 * change it. A relay that fails to start is stopped before the error is thrown.
 */
export async function startTestRelay(
	options: { readonly token?: string } = {},
): Promise<TestRelay> {
	const child: Child = Bun.spawn([process.execPath, RELAY_CLI, "serve"], {
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		env: {
			PATH: process.env["PATH"] ?? "",
			RELAY_DATA: makeTempDir("traj-relay-"),
			RELAY_PORT: "0",
			...(options.token === undefined ? {} : { RELAY_TOKEN: options.token }),
		},
	})
	try {
		const origin = await listeningOrigin(child)
		return { origin, stop: () => stopChild(child) }
	} catch (error) {
		await stopChild(child)
		throw error
	}
}

/** Reads the relay's stdout until it prints its origin, then keeps draining it so the relay never blocks on a full pipe. */
async function listeningOrigin(child: Child): Promise<string> {
	const reader = child.stdout.getReader()
	const decoder = new TextDecoder()
	const timer = setTimeout(() => child.kill(), START_TIMEOUT_MS)
	let text = ""
	try {
		for (;;) {
			const { done, value } = await reader.read()
			if (done) break
			text += decoder.decode(value, { stream: true })
			const match = LISTENING.exec(text)
			if (match?.[1] !== undefined) {
				discard(reader)
				return match[1]
			}
		}
	} finally {
		clearTimeout(timer)
	}
	const errors = await new Response(child.stderr).text()
	throw new Error(`the test relay did not start listening: ${errors.trim() || "no error output"}`)
}

/** Reads and drops everything the relay still writes, in the background. */
function discard(reader: { read(): Promise<{ readonly done: boolean }> }): void {
	void (async () => {
		let next = await reader.read()
		while (!next.done) next = await reader.read()
	})().catch(() => undefined)
}

/** Asks the relay to stop, as its own signal handler expects, and kills it if it has not exited in time. */
async function stopChild(child: Child): Promise<void> {
	child.kill()
	let timer: ReturnType<typeof setTimeout> | undefined
	const grace = new Promise<false>((done) => {
		timer = setTimeout(() => done(false), STOP_GRACE_MS)
	})
	const exited = await Promise.race([child.exited.then(() => true), grace])
	clearTimeout(timer)
	if (!exited) {
		child.kill("SIGKILL")
		await child.exited
	}
}
