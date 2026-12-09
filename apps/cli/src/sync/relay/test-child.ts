/** A child process a test runs as its own server, such as the relay or the test issuer. */
export type Child = Bun.Subprocess<"ignore", "pipe", "pipe">

/** How long a child may take to start listening before the test gives up on it. */
const START_TIMEOUT_MS = 30_000

/** How long a stopped child may take to exit on SIGTERM before it is killed. */
const STOP_GRACE_MS = 5_000

/**
 * Starts `script` with `bun` over `env`, and resolves with its origin once its stdout prints a line `listening` matches. A
 * child that fails to start is stopped before the error is thrown. `label` names it in that error.
 */
export async function spawnListening(
	label: string,
	script: string,
	env: Record<string, string>,
	listening: RegExp,
): Promise<{ readonly child: Child; readonly origin: string }> {
	const child: Child = Bun.spawn([process.execPath, script], {
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		env,
	})
	try {
		return { child, origin: await listeningOrigin(label, child, listening) }
	} catch (error) {
		await stopChild(child)
		throw error
	}
}

/** Reads the child's stdout until it prints its origin, then keeps draining it so the child never blocks on a full pipe. */
async function listeningOrigin(label: string, child: Child, listening: RegExp): Promise<string> {
	const reader = child.stdout.getReader()
	const decoder = new TextDecoder()
	const timer = setTimeout(() => child.kill(), START_TIMEOUT_MS)
	let text = ""
	try {
		for (;;) {
			const { done, value } = await reader.read()
			if (done) break
			text += decoder.decode(value, { stream: true })
			const match = listening.exec(text)
			if (match?.[1] !== undefined) {
				discard(reader)
				return match[1]
			}
		}
	} finally {
		clearTimeout(timer)
	}
	const errors = await new Response(child.stderr).text()
	throw new Error(`the ${label} did not start listening: ${errors.trim() || "no error output"}`)
}

/** Reads and drops everything the child still writes, in the background. */
function discard(reader: { read(): Promise<{ readonly done: boolean }> }): void {
	void (async () => {
		let next = await reader.read()
		while (!next.done) next = await reader.read()
	})().catch(() => undefined)
}

/** Asks the child to stop, as its own signal handler expects, and kills it if it has not exited in time. */
export async function stopChild(child: Child): Promise<void> {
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
