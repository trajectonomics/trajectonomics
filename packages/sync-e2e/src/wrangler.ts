import { createRequire } from "node:module"
import { createServer } from "node:net"
import { dirname, join, resolve } from "node:path"

const REPO = resolve(import.meta.dir, "..", "..", "..")

/** The hosted relay's config, in this repository: `apps/relay/wrangler.jsonc`. */
export const RELAY_WRANGLER_CONFIG: string = join(REPO, "apps/relay/wrangler.jsonc")

/** The wrangler binary, run under Node. Copied from `apps/relay/src/cloudflare/test-wrangler-spawn.ts`. */
export function wranglerBin(): string {
	const require = createRequire(join(REPO, "apps", "relay", "package.json"))
	return join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js")
}

/** A port nothing listens on, for wrangler to take. Copied from `apps/relay/src/cloudflare/test-wrangler-spawn.ts`. */
export async function freePort(): Promise<number> {
	return new Promise((resolvePort, reject) => {
		const server = createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const address = server.address()
			server.close(() =>
				typeof address === "object" && address !== null
					? resolvePort(address.port)
					: reject(new Error("no port")),
			)
		})
	})
}

/** `--var` overrides, one `NAME:value` argument each. Copied from `apps/relay/src/cloudflare/test-wrangler-spawn.ts`. */
export function varArgs(vars: Readonly<Record<string, string>>): string[] {
	return Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`])
}
