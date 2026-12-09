/** A child process a test runs as its own server: the relay, the test issuer, or the MCP server. */
export type Child = Bun.Subprocess<"ignore", "pipe", "pipe">

/** Starts `script` with `bun` over `env`, resolving with its origin once stdout matches `listening`. */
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

async function listeningOrigin(label: string, child: Child, listening: RegExp): Promise<string> {
	const reader = child.stdout.getReader()
	const decoder = new TextDecoder()
	const timer = setTimeout(() => child.kill(), 30_000)
	let text = ""
	try {
		for (;;) {
			const { done, value } = await reader.read()
			if (done) break
			text += decoder.decode(value, { stream: true })
			const match = listening.exec(text)
			if (match?.[1] !== undefined) {
				discard(reader)
				return new URL(match[1]).origin
			}
		}
	} finally {
		clearTimeout(timer)
	}
	const errors = await new Response(child.stderr).text()
	throw new Error(`the ${label} did not start listening: ${errors.trim() || "no error output"}`)
}

function discard(reader: { read(): Promise<{ readonly done: boolean }> }): void {
	void (async () => {
		for (;;) {
			const { done } = await reader.read()
			if (done) return
		}
	})()
}

/** Stops a child and waits for it to exit, killing it after a grace. Safe more than once. */
export async function stopChild(child: Child): Promise<void> {
	child.kill()
	const exited = child.exited
	const grace = new Promise<void>((resolveGrace) => setTimeout(resolveGrace, 5_000))
	await Promise.race([exited.then(() => undefined), grace])
	if (child.exitCode === null) child.kill(9)
}
