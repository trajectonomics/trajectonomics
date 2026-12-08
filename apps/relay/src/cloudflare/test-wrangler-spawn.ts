import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import { dirname, join, resolve } from "node:path"
import { makeTempDir } from "../bun/test-temp"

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

/**
 * The config at `path` with `vars` set over its own. `wrangler dev` applies `--var` to its first config only, so a
 * worker that is not first takes its variables from a config of its own. The copy keeps the original's bindings, and
 * makes its `main` and migrations directory absolute, so it resolves them as the original does. It is written to a
 * scratch directory that `removeTempDirs` clears.
 */
export function configWithVars(path: string, vars: Readonly<Record<string, string>>): string {
	const dir = dirname(path)
	const file = Bun.JSONC.parse(readFileSync(path, "utf8")) as WranglerFile
	const copy = {
		...file,
		main: resolve(dir, file.main),
		vars: { ...file.vars, ...vars },
		d1_databases: file.d1_databases?.map((database) => ({
			...database,
			migrations_dir: resolve(dir, database.migrations_dir),
		})),
	}
	const out = join(makeTempDir(), "wrangler.json")
	writeFileSync(out, JSON.stringify(copy, null, 2))
	return out
}

/** The parts of a wrangler config this copy reads; the rest passes through unchanged. */
type WranglerFile = {
	readonly main: string
	readonly vars?: Readonly<Record<string, string>>
	readonly d1_databases?: readonly { readonly migrations_dir: string }[]
}
