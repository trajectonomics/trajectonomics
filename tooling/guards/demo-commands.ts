import { childOf, GLOBAL_OPTIONS, optionsOf, ROOT_INDEX, type SourceReader } from "./command-tree"

/** One demo line as the walker reads it: the words that name a command, and the flags it takes. */
type ParsedLine = { readonly path: readonly string[]; readonly flags: readonly string[] }

/** The flag name a line spells, in the camelCase an option key uses: `as-of` becomes `asOf`. */
const camel = (flag: string) =>
	flag.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())

/** A quoted string. Blanked before brackets are counted, so a `]` in a description is not a closer. */
const QUOTED = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g

/** The `[...]` of `GLOBAL_OPTIONS`, through the `]` that closes the array rather than its first tuple. */
function globalOptionsOf(text: string): string {
	const open = /GLOBAL_OPTIONS[^=]*=\s*\[/.exec(text)
	if (open === null) return ""
	const from = open.index + open[0].length - 1
	const rest = text.slice(from).replace(QUOTED, (span) => " ".repeat(span.length))
	let depth = 0
	for (let at = 0; at < rest.length; at += 1) {
		if (rest[at] === "[") depth += 1
		if (rest[at] !== "]") continue
		depth -= 1
		if (depth === 0) return text.slice(from, from + at + 1)
	}
	return text.slice(from)
}

/** The flag a token spells, dashes kept and `=value` dropped, or undefined when the token is a word. */
function flagOf(token: string): string | undefined {
	const long = /^(--[a-z][a-z0-9-]*)(?:=.*)?$/.exec(token)
	const name = long?.[1]
	if (name !== undefined) return name
	return /^-[A-Za-z]$/.test(token) ? token : undefined
}

/** The words that name the command and the flags that follow it; a redirection target is not read. */
function parseLine(line: string): ParsedLine {
	const tokens = line.trim().split(/\s+/).slice(1)
	const cut = tokens.findIndex((token) => /^[-|>]/.test(token))
	const words = cut === -1 ? tokens : tokens.slice(0, cut)
	const flags = tokens.flatMap((token) => {
		const flag = flagOf(token)
		return flag === undefined ? [] : [flag]
	})
	return { path: words.filter((word) => !word.startsWith("-")), flags }
}

/** Whether the leaf's own keys or the global list declare this flag. */
function declared(flag: string, options: string, listed: string): boolean {
	if (!flag.startsWith("--")) {
		return new RegExp(String.raw`(^|[^\w-])${flag}(?![\w-])`).test(listed)
	}
	const name = flag.slice(2)
	return (
		new RegExp(String.raw`\b${camel(name)}\s*:`).test(options) ||
		new RegExp(String.raw`--${name}\b`).test(listed)
	)
}

/** Why a leaf takes no one of the line's flags, or `undefined` when it takes every one of them. */
function flagProblem(
	command: string,
	leaf: string,
	line: ParsedLine,
	read: SourceReader,
): string | undefined {
	const options = optionsOf(read(leaf) ?? "")
	const listed = globalOptionsOf(read(GLOBAL_OPTIONS) ?? "")
	const missing = line.flags.find((flag) => !declared(flag, options, listed))
	if (missing === undefined) return undefined
	return `\`${command}\`: \`${leaf}\` has no \`${missing}\` option.`
}

/** Why a demo line names a command the CLI does not define, or `undefined` when it names a real one. */
export function demoCommandProblem(command: string, read: SourceReader): string | undefined {
	const line = parseLine(command)
	if (line.path.length === 0) return `\`${command}\` names no command.`
	let group = ROOT_INDEX
	for (const token of line.path) {
		const child = childOf(group, token, read)
		if (child === undefined) return `\`${command}\`: \`${group}\` defines no \`${token}\`.`
		if (child.kind === "leaf") return flagProblem(command, child.file, line, read)
		group = child.file
	}
	return `\`${command}\`: \`${group}\` is a group, so the line names no command of its own.`
}
