import { cpSync, existsSync, rmSync } from "node:fs"
import { join } from "node:path"

/**
 * The Site's build copies two hosted Demos into its own assets:
 *
 * - the Dashboard's hosted Demo under `/demo/` ([ADR 0031](../docs/adr/0031-the-site-serves-the-hosted-demo-with-a-scoped-csp.md)),
 *   built by `@trajectonomics/web#build:hosted` as `apps/web/dist-hosted/`;
 * - the OpenJot Demo under `/openjot/demo/` ([ADR 0039](../docs/adr/0039-the-openjot-page-is-live-and-the-home-wins-the-hero.md)),
 *   built by `@trajectonomics/openjot#build:demo` as `apps/openjot/build-demo/`.
 *
 * Both tasks are dependencies of the Site's turbo `build` task. Run under turbo, the tasks have
 * already written their outputs, so this only copies. Run directly (`bun run build` inside
 * `apps/site`), it builds both first, so a direct run never copies a stale or missing build. Turbo
 * sets `TURBO_HASH` for every task it runs.
 */
const SITE_ROOT = join(import.meta.dir, "..")
const REPOSITORY_ROOT = join(SITE_ROOT, "..", "..")

const DEMOS = [
	{
		name: "Dashboard",
		source: join(SITE_ROOT, "..", "web", "dist-hosted"),
		destination: join(SITE_ROOT, "dist", "demo"),
		task: "@trajectonomics/web#build:hosted",
	},
	{
		name: "OpenJot",
		source: join(SITE_ROOT, "..", "openjot", "build-demo"),
		destination: join(SITE_ROOT, "dist", "openjot", "demo"),
		task: "@trajectonomics/openjot#build:demo",
	},
] as const

/** Build each hosted Demo with the same commands the turbo tasks run. */
function buildHostedDemos(): number {
	const build = Bun.spawnSync(
		["bunx", "turbo", "run", ...DEMOS.map((demo) => demo.task), "--concurrency=2"],
		{ cwd: REPOSITORY_ROOT, stdio: ["inherit", "inherit", "inherit"] },
	)
	return build.exitCode ?? 1
}

if (process.env["TURBO_HASH"]) {
	// Under turbo the `build` task has already run both Demo builds.
	for (const demo of DEMOS) {
		if (!existsSync(join(demo.source, "index.html"))) {
			console.error(
				`copy-demo: ${demo.source} is missing; the turbo task ${demo.task} must run first.`,
			)
			process.exit(1)
		}
	}
} else {
	const code = buildHostedDemos()
	if (code !== 0) process.exit(code)
}

for (const demo of DEMOS) {
	if (!existsSync(join(demo.source, "index.html"))) {
		console.error(`copy-demo: ${demo.source} has no index.html after the ${demo.name} build.`)
		process.exit(1)
	}
	rmSync(demo.destination, { recursive: true, force: true })
	cpSync(demo.source, demo.destination, { recursive: true })
	console.log(`copy-demo: copied ${demo.source} to ${demo.destination}.`)
}
