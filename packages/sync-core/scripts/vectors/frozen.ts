import { isWellFormed } from "../../src/bytes"
import { canonicalize, type JsonObject, type JsonValue, sha256, toHex } from "../../src/index"

/** For each vector file, each frozen name mapped to the SHA-256 of its JCS bytes. */
export type Frozen = Record<string, Record<string, string>>

/** The named entries of one vector file: its cases, or each key of `minorDigits` or `logs`. */
function namedEntries(file: JsonObject): [string, JsonValue][] {
	if (Array.isArray(file["cases"])) {
		return file["cases"].map((vector) => [String((vector as JsonObject)["name"]), vector])
	}
	for (const key of ["minorDigits", "logs"]) {
		const map = file[key]
		if (typeof map === "object" && map !== null && !Array.isArray(map)) {
			return Object.entries(map)
		}
	}
	return []
}

/**
 * The vectors refuse on purpose the values JCS has no form for (1.5, 2^53, a lone surrogate), so
 * those are hashed as `{"$number": text}` or `{"$string": escaped text}`. Every other value keeps
 * its JCS bytes, and a change to one of them still changes the digest.
 */
function jcsSafe(value: JsonValue): JsonValue {
	if (typeof value === "number" && !Number.isSafeInteger(value)) return { $number: String(value) }
	if (typeof value === "string" && !isWellFormed(value)) return { $string: JSON.stringify(value) }
	if (Array.isArray(value)) return value.map(jcsSafe)
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jcsSafe(item)]))
	}
	return value
}

function hash(value: JsonValue): string {
	return toHex(sha256(new TextEncoder().encode(canonicalize(jcsSafe(value)))))
}

/** Every vector file's named entries, each hashed over its canonical JSON. */
export function freezeEntries(files: Record<string, JsonObject>): Frozen {
	return Object.fromEntries(
		Object.entries(files).map(([file, body]) => [
			file,
			Object.fromEntries(namedEntries(body).map(([name, value]) => [name, hash(value)])),
		]),
	)
}

/** Each name that appears more than once within one file, whether or not that file is frozen. */
export function duplicateProblems(files: Record<string, JsonObject>): string[] {
	return Object.entries(files).flatMap(([file, body]) => {
		const names = namedEntries(body).map(([name]) => name)
		const repeated = names.filter((name, index) => names.indexOf(name) !== index)
		return [...new Set(repeated)].map((name) => `${file}: case "${name}" is named more than once`)
	})
}

function releasedProblems(file: string, cases: Record<string, string>, current: Frozen): string[] {
	if (!Object.hasOwn(current, file)) return [`${file}: the frozen file is missing`]
	return Object.entries(cases).flatMap(([name, digest]) => {
		if (!Object.hasOwn(current[file] ?? {}, name)) return [`${file}: case "${name}" is missing`]
		return current[file]?.[name] === digest ? [] : [`${file}: case "${name}" changed`]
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
