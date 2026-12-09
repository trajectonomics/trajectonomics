import { readdirSync, readFileSync } from "node:fs"
import { isWellFormed } from "../../src/bytes"
import { type JsonObject, type JsonValue, sha256, toHex } from "../../src/index"
import { canonicalUnbounded } from "./canonical-unbounded"

/** For each vector file, each frozen name mapped to the SHA-256 of its JCS bytes. */
export type Frozen = Record<string, Record<string, string>>

/** The list of threat rows with no scenario, and why: a guard's input, not a vector. */
const NOT_VECTORS = new Set(["scenarios/untested.json"])

/**
 * Every vector file under `directory`, subfolders included, keyed by its path relative to it
 * (`merge.json`, `scenarios/rollback.json`).
 */
export function readVectorFiles(directory: string): Record<string, JsonObject> {
	return Object.fromEntries(
		readdirSync(directory, { recursive: true, encoding: "utf8" })
			.map((path) => path.replaceAll("\\", "/"))
			.filter((path) => path.endsWith(".json") && !NOT_VECTORS.has(path))
			.sort()
			.map((path) => [path, JSON.parse(readFileSync(`${directory}${path}`, "utf8")) as JsonObject]),
	)
}

/**
 * The named entries of one vector file: its cases by `name`, each key of `minorDigits` or `logs`,
 * or a whole scenario by its `id`. A file of any other shape is refused, so nothing goes unfrozen
 * without notice.
 */
function namedEntries(file: string, body: JsonObject): [string, JsonValue][] {
	if (Array.isArray(body["cases"])) {
		return body["cases"].map((vector) => [String((vector as JsonObject)["name"]), vector])
	}
	for (const key of ["minorDigits", "logs"]) {
		const map = body[key]
		if (typeof map === "object" && map !== null && !Array.isArray(map)) {
			return Object.entries(map)
		}
	}
	if (typeof body["id"] === "string") return [[body["id"], body]]
	throw new Error(
		`${file}: no cases, minorDigits, logs or scenario id, so nothing in it can be frozen`,
	)
}

/**
 * The vectors refuse on purpose the values JCS has no form for (1.5, 2^53, a lone surrogate), so
 * those are hashed as `{"$number": text}` or `{"$string": escaped text}`. A real key that starts
 * with `$` gains another `$`, so it can never look like one of those. Every other value keeps its
 * JCS bytes, and a change to any value still changes the digest.
 */
function jcsSafe(value: JsonValue): JsonValue {
	if (typeof value === "number" && !Number.isSafeInteger(value)) return { $number: String(value) }
	if (typeof value === "string" && !isWellFormed(value)) return { $string: JSON.stringify(value) }
	if (Array.isArray(value)) return value.map(jcsSafe)
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [
				key.startsWith("$") ? `$${key}` : key,
				jcsSafe(item),
			]),
		)
	}
	return value
}

/**
 * The SHA-256 of one entry's canonical JSON, as hex. The text has no depth limit here: a case's outputs can nest
 * 64 levels (json.json), and `canonicalUnbounded` writes the same text `canonicalize` writes for every value below it.
 */
export function digest(value: JsonValue): string {
	return toHex(sha256(new TextEncoder().encode(canonicalUnbounded(jcsSafe(value)))))
}

/** Every vector file's named entries, each hashed over its canonical JSON. */
export function freezeEntries(files: Record<string, JsonObject>): Frozen {
	return Object.fromEntries(
		Object.entries(files).map(([file, body]) => [
			file,
			Object.fromEntries(namedEntries(file, body).map(([name, value]) => [name, digest(value)])),
		]),
	)
}

/** Each name that appears more than once within one file, whether or not that file is frozen. */
function duplicateProblems(files: Record<string, JsonObject>): string[] {
	return Object.entries(files).flatMap(([file, body]) => {
		const names = namedEntries(file, body).map(([name]) => name)
		const repeated = names.filter((name, index) => names.indexOf(name) !== index)
		return [...new Set(repeated)].map((name) => `${file}: case "${name}" is named more than once`)
	})
}

function releasedProblems(file: string, cases: Record<string, string>, current: Frozen): string[] {
	if (!Object.hasOwn(current, file)) return [`${file}: the frozen file is missing`]
	return Object.entries(cases).flatMap(([name, frozen]) => {
		if (!Object.hasOwn(current[file] ?? {}, name)) return [`${file}: case "${name}" is missing`]
		return current[file]?.[name] === frozen ? [] : [`${file}: case "${name}" changed`]
	})
}

/** Problems with the current vector files against what was released. Adding a case or a file is never one. */
export function checkFrozen(released: Frozen, files: Record<string, JsonObject>): string[] {
	const current = freezeEntries(files)
	return [
		...duplicateProblems(files),
		...Object.entries(released).flatMap(([file, cases]) => releasedProblems(file, cases, current)),
	]
}
