import { existsSync } from "node:fs"
import { readConfig } from "./config"
import { type Oracle, StdioOracle } from "./differential-oracle"
import { runDifferential } from "./differential-run"
import { loadVectors } from "./vectors"

/**
 * The differential run (ADR 0008, layer 5; ADR 0011): every mutant the fuzz builds, sent to the TypeScript
 * target and to the Rust oracle, with their answers compared. `bun run differential` in this package. It is
 * not part of `check`: the nightly job runs it with `SYNC_ORACLE_BIN` set to a built `sync-oracle`.
 */

type Env = Record<string, string | undefined>

const BUILD_HINT =
	"build it with `cargo build --features sync-harness --bin sync-oracle` in apps/openjot/src-tauri"

/** The oracle binary. `SYNC_ORACLE_BIN` is required and must name an existing file. */
export function oracleBinOf(env: Env): string {
	const bin = env["SYNC_ORACLE_BIN"]
	if (bin === undefined || bin === "") {
		throw new Error(`SYNC_ORACLE_BIN must name the sync-oracle binary; ${BUILD_HINT}`)
	}
	if (!existsSync(bin)) throw new Error(`SYNC_ORACLE_BIN names no file: ${bin}; ${BUILD_HINT}`)
	return bin
}

/**
 * Runs the differential under the environment's configuration. Returns the exit code: 1 on any difference.
 * An injected oracle (a test's stub) replaces the stdio one, and its `bin` is then only the name the
 * reproduction lines print, so the environment need not name a real binary.
 */
export async function main(
	env: Env = process.env,
	injected?: { readonly oracle: Oracle; readonly bin: string },
): Promise<number> {
	const config = readConfig(env)
	const bin = injected?.bin ?? oracleBinOf(env)
	const oracle = injected?.oracle ?? new StdioOracle(bin)
	try {
		const summary = await runDifferential({ config, vectors: loadVectors(), oracle, bin })
		if (summary.differenceCounts.size > 0) {
			const counts = [...summary.differenceCounts].map(([target, count]) => `${target}=${count}`)
			console.log(`differences by target: ${counts.join(" ")}`)
		}
		if (summary.unmirrored.size > 0) {
			const counts = [...summary.unmirrored].map(([target, count]) => `${target}=${count}`)
			console.log(
				`not compared (the oracle does not mirror their op yet, PENDING_OPS in vectors.rs): ${counts.join(" ")}`,
			)
		}
		console.log(
			`sync differential: seed=${config.seed} scale=${config.scale} targets=${summary.targets} seeds=${summary.seeds} mutants=${summary.mutants} skipped=${summary.skipped} differences=${summary.differences} in ${(summary.ms / 1000).toFixed(1)}s`,
		)
		return summary.differences === 0 ? 0 : 1
	} finally {
		oracle.close()
	}
}

if (import.meta.main) {
	main().then(
		(code) => {
			process.exitCode = code
		},
		(error: unknown) => {
			console.error(error instanceof Error ? error.message : String(error))
			process.exitCode = 2
		},
	)
}
