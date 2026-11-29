import type { BuiltFile } from "./built-files"
import { fileAt } from "./built-files"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"

/** The Site serves the Dashboard's hosted Demo under this prefix, as static assets ([ADR 0031]). */
export const DEMO_PREFIX = "demo/"

/** The Site serves the OpenJot Demo under this prefix ([ADR 0039]). */
export const OPENJOT_DEMO_PREFIX = "openjot/demo/"

/** The Dashboard Demo's home, which the Site must always build. */
export const DEMO_HOME = `${DEMO_PREFIX}index.html`

/** The OpenJot Demo's home, which the Site's OpenJot hero frames. */
export const OPENJOT_DEMO_HOME = `${OPENJOT_DEMO_PREFIX}index.html`

/** The Workers Static Assets headers file at the assets root. */
export const HEADERS_FILE = "_headers"

/** The patterns the Site's `_headers` file carries: the two Demos, and nothing else. */
export const DEMO_HEADER_PATTERN = "/demo/*"
export const OPENJOT_DEMO_HEADER_PATTERN = "/openjot/demo/*"
export const DEMO_HEADER_PATTERNS: readonly string[] = Object.freeze([
	DEMO_HEADER_PATTERN,
	OPENJOT_DEMO_HEADER_PATTERN,
])

/** The path prefix a Demo file is served under: `/demo/`, or `/openjot/demo/`. */
export function demoBase(path: string): string | undefined {
	const built = path.startsWith("/") ? path.slice(1) : path
	if (built.startsWith(DEMO_PREFIX)) return `/${DEMO_PREFIX}`
	if (built.startsWith(OPENJOT_DEMO_PREFIX)) return `/${OPENJOT_DEMO_PREFIX}`
	return undefined
}

/** Whether a built file belongs to a hosted Demo rather than to the Site's own pages. */
export function isDemoFile(path: string): boolean {
	return demoBase(path) !== undefined
}

/** The Demos' built pages: the files the Demos' own rules judge. */
export function demoPages(files: readonly BuiltFile[]): readonly BuiltFile[] {
	return files.filter((file) => isDemoFile(file.path) && file.path.endsWith(".html"))
}

/** Both Demos' homes are built, because the Site links the Dashboard and frames the OpenJot app. */
export function checkDemoHome(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return [DEMO_HOME, OPENJOT_DEMO_HOME].flatMap((home) => {
		if (fileAt(files, home) !== undefined) return []
		return [
			buildFailure(
				"DEMO_HOME_MISSING",
				home,
				`the hosted Demo built no home at ${home}; a Site link to it would 404.`,
			),
		]
	})
}
