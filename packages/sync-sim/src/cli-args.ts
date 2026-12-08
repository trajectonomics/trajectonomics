import type { Bug } from "./types"

export type Options = {
	readonly seed?: number
	readonly seeds?: readonly [number, number]
	readonly ticks: number
	readonly bug?: Bug
	readonly trace: boolean
	readonly shrink: boolean
	readonly out?: string
	readonly replay?: string
	readonly kind?: string
}

export const USAGE = `usage:
  bun run sim --seed <n> [--ticks 500] [--bug tie|drop-ack] [--trace] [--shrink [--kind <k>]] [--out <file>]
  bun run sim --seeds <a>..<b> [--ticks 500] [--bug tie|drop-ack]
  bun run sim --replay <file.json>`

const SWITCHES = new Set(["--trace", "--shrink"])

/** Reads `--name value` pairs and the two switches. A missing value reads as the empty text. */
export function parseArgs(argv: readonly string[]): Options {
	const values = new Map<string, string>()
	const switches = new Set<string>()
	for (let index = 0; index < argv.length; index++) {
		const name = argv[index] ?? ""
		if (SWITCHES.has(name)) {
			switches.add(name)
		} else {
			values.set(name, argv[index + 1] ?? "")
			index += 1
		}
	}
	return optionsOf(values, switches)
}

function optionsOf(values: ReadonlyMap<string, string>, switches: ReadonlySet<string>): Options {
	const seed = values.get("--seed")
	const range = values.get("--seeds")
	return {
		...optional("seed", seed === undefined ? undefined : whole("--seed", seed)),
		...(range === undefined ? {} : { seeds: rangeOf(range) }),
		ticks: whole("--ticks", values.get("--ticks") ?? "500"),
		...optional("bug", bugOf(values.get("--bug"))),
		trace: switches.has("--trace"),
		shrink: switches.has("--shrink"),
		...optional("out", values.get("--out")),
		...optional("replay", values.get("--replay")),
		...optional("kind", values.get("--kind")),
	}
}

function optional<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
	return value === undefined ? {} : ({ [key]: value } as Record<K, V>)
}

/** A mistyped number, range or bug stops the run, so a typo can never print a false green. */
function whole(name: string, text: string): number {
	if (!/^[0-9]+$/.test(text))
		throw new Error(`${name} takes a whole number, not "${text}"\n${USAGE}`)
	return Number(text)
}

function rangeOf(text: string): readonly [number, number] {
	const match = /^([0-9]+)\.\.([0-9]+)$/.exec(text)
	const [from, to] = [Number(match?.[1]), Number(match?.[2])]
	if (match === null || from > to)
		throw new Error(`--seeds takes <a>..<b>, not "${text}"\n${USAGE}`)
	return [from, to]
}

function bugOf(text: string | undefined): Bug | undefined {
	if (text === undefined || text === "tie" || text === "drop-ack") return text
	throw new Error(`--bug takes tie or drop-ack, not "${text}"\n${USAGE}`)
}
