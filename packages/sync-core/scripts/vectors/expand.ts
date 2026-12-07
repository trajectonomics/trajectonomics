import type { LogEntry } from "../../src/index"

/**
 * An entry a named log holds: a signed entry, `null` for a malformed one, or a reference to one entry
 * of another log, optionally with a `patch` deep-merged into it (for a fault the chain or shape check
 * meets before the signature, so the entry needs no new signature).
 */
export type LogItem =
	| LogEntry
	| null
	| { readonly log: string; readonly at: number; readonly patch?: Record<string, unknown> }

/** A named log: the first `take` entries of `from`, then its own `entries`. Every log is defined once. */
export type LogDef = {
	readonly from?: string
	readonly take?: number
	readonly entries?: readonly LogItem[]
}

export type LogDefs = Record<string, LogDef>

type Repeat = { readonly repeat: unknown; readonly count: number }

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value)

const isRepeat = (value: unknown): value is Repeat =>
	isObject(value) &&
	Object.keys(value).sort().join() === "count,repeat" &&
	typeof value["count"] === "number"

const isRef = (value: unknown): value is { log: string; at?: number; patch?: unknown } =>
	isObject(value) && typeof value["log"] === "string"

/** The entries a named log holds: its prefix first, then its tail. Throws on a name no log has. */
export function resolveLog(defs: LogDefs, name: string): unknown[] {
	const def = defs[name]
	if (def === undefined) throw new Error(`no log named ${name}`)
	const base = def.from === undefined ? [] : resolveLog(defs, def.from).slice(0, def.take)
	return [...base, ...(def.entries ?? []).map((item) => (isRef(item) ? entryAt(defs, item) : item))]
}

function entryAt(defs: LogDefs, ref: { log: string; at?: number; patch?: unknown }): unknown {
	const entry = resolveLog(defs, ref.log)[ref.at ?? 0]
	return ref.patch === undefined ? entry : deepMerge(entry, ref.patch)
}

/** `base` with each key of `patch` set, recursing into objects; any other value replaces the base's. */
function deepMerge(base: unknown, patch: unknown): unknown {
	if (!isObject(base) || !isObject(patch)) return patch
	const out: Record<string, unknown> = { ...base }
	for (const [key, value] of Object.entries(patch)) out[key] = deepMerge(base[key], value)
	return out
}

/**
 * Expands a vector's inputs. `{ "log": name }` becomes that log's entries, `{ "log": name, "at": i }`
 * one of them, and `{ "repeat": x, "count": n }` is n copies of x, or x repeated n times when x is a
 * string. Inside a list, a repeat of an object is spliced in, so a list can hold a run and then one more.
 */
export function expandInputs(value: unknown, defs: LogDefs): unknown {
	if (Array.isArray(value)) return value.flatMap((item) => expandItem(item, defs))
	if (isRepeat(value)) return repeated(value, defs)
	if (isRef(value))
		return value.at === undefined ? resolveLog(defs, value.log) : entryAt(defs, value)
	if (!isObject(value)) return value
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [key, expandInputs(item, defs)]),
	)
}

function expandItem(item: unknown, defs: LogDefs): unknown[] {
	if (isRepeat(item) && typeof item.repeat !== "string") {
		return Array.from({ length: item.count }, () => expandInputs(item.repeat, defs))
	}
	return [expandInputs(item, defs)]
}

function repeated(value: Repeat, defs: LogDefs): unknown {
	if (typeof value.repeat === "string") return value.repeat.repeat(value.count)
	return Array.from({ length: value.count }, () => expandInputs(value.repeat, defs))
}
