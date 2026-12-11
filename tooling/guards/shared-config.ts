import { extendsOf, resolveEntry, tsconfigDrift } from "./tsconfig-chain"

/** Which shared-config rule a drift breaks. */
export type Check = "biome-extends" | "tsconfig-extends" | "biome-version"

/** A reviewed drift that stays until it is fixed: the check, the directory, and why it stays. */
export interface Allowance {
	readonly check: Check
	readonly directory: string
	readonly reason: string
}

/** One drift the guard found: check and directory match an allowance; path names the file. */
export interface Drift {
	readonly check: Check
	readonly directory: string
	readonly path: string
	readonly detail: string
}

/** A package as the guard reads it: directory, lint script, biome.json, declared Biome version. */
export interface PackageConfig {
	readonly directory: string
	readonly lintScript?: string | undefined
	readonly biomeConfig?: unknown
	readonly biomeVersion?: string | undefined
}

/** The pinned Biome version, as in tooling/config/biome/base.json's $schema. */
export const BIOME_VERSION = "2.6.3"

const SHARED_BIOME = "tooling/config/"

/** Whether a biome.json extends a config under tooling/config/. */
export function biomeConfigExtendsShared(directory: string, config: unknown): boolean {
	return extendsOf(config).some((entry) => resolveEntry(directory, entry).startsWith(SHARED_BIOME))
}

function repoPath(directory: string, file: string): string {
	return directory === "." ? file : `${directory}/${file}`
}

function drift(check: Check, directory: string, path: string, detail: string): Drift {
	return { check, directory, path, detail }
}

function packageDrifts(pkg: PackageConfig): Drift[] {
	const drifts: Drift[] = []
	if (pkg.biomeVersion !== undefined && pkg.biomeVersion !== BIOME_VERSION) {
		const detail = `@biomejs/biome is ${pkg.biomeVersion}, not the pinned ${BIOME_VERSION}`
		drifts.push(
			drift("biome-version", pkg.directory, repoPath(pkg.directory, "package.json"), detail),
		)
	}
	const lint = pkg.lintScript
	const lintUsesBiome = lint !== undefined && /\bbiome\b/.test(lint)
	if (lintUsesBiome && !biomeConfigExtendsShared(pkg.directory, pkg.biomeConfig)) {
		const detail =
			pkg.biomeConfig === undefined
				? "has a Biome lint script but no biome.json"
				: "biome.json does not extend tooling/config/**"
		drifts.push(
			drift("biome-extends", pkg.directory, repoPath(pkg.directory, "biome.json"), detail),
		)
	}
	return drifts
}

/** Every drift in a snapshot of the tree's packages and tsconfigs, sorted by check, directory, path. */
export function driftsIn(
	packages: readonly PackageConfig[],
	tsconfigs: ReadonlyMap<string, unknown>,
): Drift[] {
	const fromTsconfigs = [...tsconfigs.keys()]
		.sort()
		.map((path) => tsconfigDrift(path, tsconfigs))
		.filter((found): found is Drift => found !== undefined)
	const drifts = [...packages.flatMap(packageDrifts), ...fromTsconfigs]
	const key = (entry: Drift): string => `${entry.check} ${entry.directory} ${entry.path}`
	return drifts.sort((a, b) => key(a).localeCompare(key(b)))
}

/** Whether an allowance covers a drift: the same check in the same directory. */
export function isAllowed(drift: Drift, allowances: readonly Allowance[]): boolean {
	return allowances.some(
		(allowance) => allowance.check === drift.check && allowance.directory === drift.directory,
	)
}

/** The failure for a drift no allowance covers: the file, what is wrong, and where. */
export function describe(drift: Drift): string {
	return `${drift.path}: ${drift.detail} (${drift.check} in ${drift.directory}).`
}
