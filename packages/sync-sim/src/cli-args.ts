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
	const range = values.get("--seeds")?.split("..").map(Number)
	const bug = values.get("--bug")
	return {
		...optional("seed", seed === undefined ? undefined : Number(seed)),
		...(range === undefined ? {} : { seeds: [range[0] ?? 1, range[1] ?? 1] as const }),
		ticks: Number(values.get("--ticks") ?? 500),
		...optional("bug", bug as Bug | undefined),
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
