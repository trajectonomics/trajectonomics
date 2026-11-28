import { existsSync } from "node:fs"
import { copyFile, mkdir, readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"
import { MASCOT_POSES, type MascotPose } from "../src/lib/view/mascot.js"

/** The package the mascot's poses ship in, the one the Dashboard takes its colours from. */
const ASSETS_PACKAGE = "@trajectonomics/brand/current"

/** The folder of the Dashboard's static directory the poses are served from, so every mascot URL is stable. */
const DESTINATION = "mascot"

/**
 * The Dashboard's folder: the nearest folder above this module that holds a `package.json`. Vite bundles the config
 * and this module together beside `vite.config.ts`, and a native config load keeps this file in `scripts/`, so a walk
 * up from either finds the app and never depends on where the build was started.
 */
function appDirectory(): string {
	let directory = dirname(fileURLToPath(import.meta.url))
	while (!existsSync(join(directory, "package.json"))) {
		const parent = dirname(directory)
		if (parent === directory) throw new Error("the Dashboard's package.json was not found")
		directory = parent
	}
	return directory
}

/** Copies the poses the Dashboard draws from the brand package into its static directory at build time. */
export function mascotPoses(): Plugin {
	return {
		name: "traj-mascot-poses",
		enforce: "pre",
		// Runs before SvelteKit's own config hook reads `files.assets` ("public"), so the poses are there to copy.
		async config() {
			const app = appDirectory()
			const require = createRequire(join(app, "package.json"))
			const source = dirname(require.resolve(`${ASSETS_PACKAGE}/mascot/hello.webp`))
			const target = join(app, "public", DESTINATION)
			await mkdir(target, { recursive: true })
			for (const pose of Object.keys(MASCOT_POSES) as MascotPose[]) {
				const from = join(source, `${pose}.webp`)
				const to = join(target, `${pose}.webp`)
				// A file that already holds the same bytes is left alone, so the two build targets running at once never
				// read a pose the other is rewriting. The folder is gitignored and rewritten each build, so turbo needs
				// no input or output for it: a brand change reaches the build's hash through `^build`.
				if (existsSync(to) && (await readFile(to)).equals(await readFile(from))) continue
				await copyFile(from, to)
			}
			console.log(`copied the mascot poses into public/${DESTINATION}/`)
		},
	}
}
