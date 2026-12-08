import { createRequire } from "node:module"
import { createServer } from "node:net"
import { dirname, join } from "node:path"

/** The wrangler binary, run under Node. */
export function wranglerBin(): string {
	const require = createRequire(import.meta.url)
	return join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js")
}

/** A port nothing listens on, for wrangler to take. */
export async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const address = server.address()
			server.close(() =>
				typeof address === "object" && address !== null
					? resolve(address.port)
					: reject(new Error("no port")),
			)
		})
	})
}

/** `--var` overrides, one `NAME:value` argument each. */
export function varArgs(vars: Readonly<Record<string, string>>): string[] {
	return Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`])
}
