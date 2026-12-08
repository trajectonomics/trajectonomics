import { join } from "node:path"

const CLI = join(import.meta.dir, "cli.ts")

/** A `cli.ts serve` child process over a data directory, and the address it printed. */
export type ServeChild = { readonly proc: Bun.Subprocess; readonly url: string }

/** Starts `bun src/bun/cli.ts serve` on `dir` on a free port, and resolves once it prints its address. */
export async function spawnServe(
	dir: string,
	env: Record<string, string> = {},
): Promise<ServeChild> {
	const proc = Bun.spawn([process.execPath, CLI, "serve"], {
		env: { ...process.env, RELAY_DATA: dir, RELAY_PORT: "0", ...env },
		stdout: "pipe",
		stderr: "pipe",
	})
	const line = await firstLine(proc.stdout)
	const url = /^relay listening on (\S+) /.exec(line)?.[1]
	if (url === undefined) {
		proc.kill("SIGKILL")
		throw new Error(`the serve child did not start: ${line}`)
	}
	return { proc, url }
}

/** The first line a stream prints, read as it arrives. */
export async function firstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader()
	const decoder = new TextDecoder()
	let text = ""
	while (!text.includes("\n")) {
		const chunk = await reader.read()
		if (chunk.done) break
		text += decoder.decode(chunk.value)
	}
	reader.releaseLock()
	return text.split("\n")[0] ?? ""
}

export { CLI }
