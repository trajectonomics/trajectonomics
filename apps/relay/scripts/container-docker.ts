/** One `docker` command's exit code and its trimmed output. */
export type DockerRun = { readonly code: number; readonly out: string; readonly err: string }

/** Runs `docker` with `args`, in `cwd` and with `env` when given, and returns what it printed. */
export async function docker(
	args: readonly string[],
	options: { readonly env?: Record<string, string> } = {},
): Promise<DockerRun> {
	const proc = Bun.spawn(["docker", ...args], {
		env: options.env === undefined ? process.env : { ...process.env, ...options.env },
		stdout: "pipe",
		stderr: "pipe",
	})
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	])
	return { code, out: out.trim(), err: err.trim() }
}

/** Polls `probe` every half second until it returns true, and throws `what` with its deadline when it does not in time. */
export async function waitFor(
	what: string,
	seconds: number,
	probe: () => Promise<boolean>,
): Promise<void> {
	const deadline = Date.now() + seconds * 1000
	while (!(await probe())) {
		if (Date.now() > deadline) throw new Error(`${what} not ready within ${seconds} s`)
		await Bun.sleep(500)
	}
}

/** Whether `url` answers with a 2xx status; a refused connection is not an answer yet. */
export async function answersOk(url: string): Promise<boolean> {
	try {
		return (await fetch(url)).ok
	} catch {
		return false
	}
}
