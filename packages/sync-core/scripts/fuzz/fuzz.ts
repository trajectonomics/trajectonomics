import { expect, test } from "bun:test"
import { readConfig } from "./config"
import { lengthProbe } from "./length-probe"
import { runTarget, type TargetResult } from "./runner"
import type { Target } from "./target"
import { TARGETS } from "./targets"
import { loadVectors } from "./vectors"

const TARGET_TIMEOUT_MS = 600_000
const config = readConfig(process.env)
const vectors = loadVectors()
const started = performance.now()
const results: TargetResult[] = []

const selected = (target: Target): boolean =>
	config.only === undefined || config.only.target === target.name
const skipped = (target: Target): boolean =>
	!selected(target) || (target.argon2 === true && !config.argon2)

// A SYNC_FUZZ_ONLY that names no runnable target (an Argon2 target without SYNC_FUZZ_ARGON2=1 counts
// as none) fails, so a typo cannot pass with nothing run.
if (config.only !== undefined && !TARGETS.some((target) => !skipped(target))) {
	test("SYNC_FUZZ_ONLY selects a target that runs", () => {
		throw new Error(
			`SYNC_FUZZ_ONLY="${config.only?.target ?? ""}" selects no runnable target (an Argon2 target needs SYNC_FUZZ_ARGON2=1)`,
		)
	})
}

for (const target of TARGETS) {
	if (skipped(target)) {
		test.skip(`fuzz ${target.name}`, () => undefined)
		continue
	}
	test(
		`fuzz ${target.name}`,
		async () => {
			const result = await runTarget(target, vectors, config)
			results.push(result)
			console.log(
				`  ${result.name}: seeds=${result.seeds} mutants=${result.mutants} failures=${result.failures} seconds=${(result.ms / 1000).toFixed(1)}`,
			)
			expect(result.failures).toBe(0)
		},
		TARGET_TIMEOUT_MS,
	)
}

test("untrusted lengths fail fast", lengthProbe)

test("the run's budget is met", () => {
	const seeds = results.reduce((sum, result) => sum + result.seeds, 0)
	const mutants = results.reduce((sum, result) => sum + result.mutants, 0)
	const failures = results.reduce((sum, result) => sum + result.failures, 0)
	const seconds = (performance.now() - started) / 1000
	console.log(
		`sync fuzz: seed=${config.seed} scale=${config.scale} targets=${results.length} seeds=${seeds} mutants=${mutants} failures=${failures} in ${seconds.toFixed(1)}s`,
	)
	if (config.minMutants !== undefined) expect(mutants).toBeGreaterThanOrEqual(config.minMutants)
})
