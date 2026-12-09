import type { JsonValue } from "../../src/index"

/** `depth` arrays inside one another, the innermost one empty. The outermost array is level 1. */
export function arrayNest(depth: number): JsonValue {
	let value: JsonValue = []
	for (let level = 1; level < depth; level++) value = [value]
	return value
}

/** `depth` objects inside one another, the innermost one empty. The outermost object is level 1. */
export function objectNest(depth: number): JsonValue {
	let value: JsonValue = {}
	for (let level = 1; level < depth; level++) value = { a: value }
	return value
}

/** The JSON text of `depth` arrays inside one another, the innermost one empty. */
export function arrayText(depth: number): string {
	return "[".repeat(depth) + "]".repeat(depth)
}

/**
 * The JSON text of `depth` containers, arrays and objects alternating from the outside in, with the
 * number 1 innermost. The outermost container is an array, so every level past the first alternates.
 */
export function mixedText(depth: number): string {
	let open = ""
	let close = ""
	for (let level = 1; level <= depth; level++) {
		const odd = level % 2 === 1
		open += odd ? "[" : '{"a":'
		close = (odd ? "]" : "}") + close
	}
	return `${open}1${close}`
}
