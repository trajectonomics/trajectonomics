// `typescript` 7 is the native compiler and has no in-memory parser, so parse with the classic
// compiler that the app packages already use (`typescript-classic` in package.json).
import * as ts from "typescript-classic"

/** A tracked file as the guard reads it. */
export interface SourceFile {
	readonly path: string
	readonly text: string
}

const SOURCE = /\.(?:[cm]?[jt]s|tsx)$/
const SKIPPED = /(?:^|\/)(?:node_modules|dist|\.astro|\.agents|\.claude|\.vibe|\.grok)\//
const MAKES = ["mkdtemp", "mkdtempSync"] as const
const REMOVES = ["rm", "rmSync"] as const

/**
 * The escape hatch: files whose temporary directory a helper elsewhere removes, so no `rm` or
 * `rmSync` appears in the file itself. Each entry pairs the path with the removal it relies on, so
 * an allow-listed file says why it is exempt rather than only that it is (#544).
 */
export const ALLOWED: ReadonlyMap<string, string> = new Map<string, string>([
	[
		"skills/customer/scripts/skills-lock.test.ts",
		"Its rmSync(sandbox, { recursive: true }) in skills/customer/scripts/skills-lock.test.ts removes the outer sandbox and every directory made inside it, so the counts under-read the removals.",
	],
])

/**
 * Whether an allowance reason names a repository path that exists, so an exemption says which real
 * removal it relies on rather than any free text. The simplest robust check: the reason contains an
 * existing repo-relative path string.
 */
export function reasonNamesExistingPath(reason: string, existingPaths: Iterable<string>): boolean {
	for (const path of existingPaths) {
		if (path.length > 0 && reason.includes(path)) return true
	}
	return false
}

/**
 * Whether the guard reads this tracked path: source code outside build output and vendored skills.
 * A Svelte component is out of scope, because the guard reads JS and TS files and not Svelte
 * templates; a `.svelte.ts` module is an ordinary TS file and is read.
 */
export function isChecked(path: string): boolean {
	return SOURCE.test(path) && !SKIPPED.test(path)
}

/** The parser's view of an extension, so TypeScript and JSX parse as the toolchain reads them. */
function scriptKind(path: string): ts.ScriptKind {
	if (path.endsWith(".tsx")) return ts.ScriptKind.TSX
	if (/\.(?:[cm]?js)$/.test(path)) return ts.ScriptKind.JS
	return ts.ScriptKind.TS
}

/** The name a call goes through when it is a bare identifier or a property access, such as `fs.rm`. */
function calleeName(expression: ts.Expression): string | undefined {
	if (ts.isIdentifier(expression)) return expression.text
	if (ts.isPropertyAccessExpression(expression)) return expression.name.text
	return undefined
}

/**
 * How often every call in the file goes through each name, taken from its syntax tree. Comments,
 * string contents, template text and regex literals cannot produce a call, so an `rm` in prose or
 * in a path is not a removal, and a quote in a regex literal cannot open a fake string (#609).
 */
function callCounts(file: SourceFile): ReadonlyMap<string, number> {
	const source = ts.createSourceFile(
		file.path,
		file.text,
		ts.ScriptTarget.Latest,
		true,
		scriptKind(file.path),
	)
	const counts = new Map<string, number>()
	const visit = (node: ts.Node): void => {
		if (ts.isCallExpression(node)) {
			const name = calleeName(node.expression)
			if (name !== undefined) counts.set(name, (counts.get(name) ?? 0) + 1)
		}
		ts.forEachChild(node, visit)
	}
	visit(source)
	return counts
}

/**
 * The files that call `mkdtemp` or `mkdtempSync` more often than they call `rm` or `rmSync`, so a
 * run leaves a directory behind (#544). The check stays syntactic: a removal through an alias or a
 * spawned `rm` is not counted and still flags, and one recursive `rmSync` of a parent directory
 * reads as under-removal, so such a file is named in `allowed` with the removal it relies on. Only
 * a file whose text mentions `mkdtemp` is parsed, which keeps the repo-wide run fast. A file named
 * in `allowed` is exempt, and only a call in code counts: one in a line comment, a block comment,
 * a string, a template or a regex does not. Svelte components are not checked, as `isChecked` reads
 * only JS and TS files.
 */
export function unremovedTempDirs(
	files: readonly SourceFile[],
	allowed: ReadonlyMap<string, string> = ALLOWED,
): string[] {
	return files
		.filter((file) => file.text.includes("mkdtemp"))
		.filter((file) => {
			const counts = callCounts(file)
			const makes = MAKES.reduce((total, name) => total + (counts.get(name) ?? 0), 0)
			const removes = REMOVES.reduce((total, name) => total + (counts.get(name) ?? 0), 0)
			return makes > removes
		})
		.map((file) => file.path)
		.filter((path) => !allowed.has(path))
}
