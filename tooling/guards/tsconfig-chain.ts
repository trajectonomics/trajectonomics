import { posix } from "node:path"
import type { Drift } from "./shared-config"

/** The directory the shared tsconfigs live in; a chain reaching it inherits their compiler options. */
const SHARED_TSCONFIG = "tooling/config/tsconfig/"

/** The entries of a config's `extends`, as one string or a list, and nothing else. */
export function extendsOf(config: unknown): string[] {
	if (typeof config !== "object" || config === null || !("extends" in config)) return []
	const value: unknown = config.extends
	if (typeof value === "string") return [value]
	if (Array.isArray(value)) return value.filter((entry) => typeof entry === "string")
	return []
}

/** An extends entry resolved against the directory of the file that declares it. */
export function resolveEntry(directory: string, entry: string): string {
	const base = entry.startsWith("./") || entry.startsWith("../") ? directory : "."
	return posix.normalize(posix.join(base, entry))
}

/** Whether a tsconfig's extends chain reaches tooling/config/tsconfig/, following local files. */
export function tsconfigReachesShared(
	path: string,
	configs: ReadonlyMap<string, unknown>,
): boolean {
	const visited = new Set<string>()
	function visit(current: string): boolean {
		if (visited.has(current)) return false
		visited.add(current)
		return extendsOf(configs.get(current)).some((entry) => {
			const resolved = resolveEntry(posix.dirname(current), entry)
			if (resolved.startsWith(SHARED_TSCONFIG)) return true
			const candidates = [resolved, `${resolved}.json`, `${resolved}/tsconfig.json`]
			return candidates.some((candidate) => configs.has(candidate) && visit(candidate))
		})
	}
	return visit(path)
}

/** The tsconfig-extends drift of one tsconfig, or undefined when its chain reaches shared config. */
export function tsconfigDrift(
	path: string,
	tsconfigs: ReadonlyMap<string, unknown>,
): Drift | undefined {
	if (path.startsWith(SHARED_TSCONFIG)) return undefined
	if (tsconfigReachesShared(path, tsconfigs)) return undefined
	const detail = "its extends chain does not reach tooling/config/tsconfig/*"
	return { check: "tsconfig-extends", directory: posix.dirname(path), path, detail }
}
