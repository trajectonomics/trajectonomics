import { isWellFormed } from "./bytes"
import { SyncError } from "./errors"
import { MAX_JSON_DEPTH } from "./jcs"

/** One value the walk checks: the container it sits in, its key there, and how many containers enclose that container. */
type Slot = {
	readonly container: object
	readonly key: string
	readonly enclosing: number
}

/**
 * Reads a JSON text under the one reading rule (ADR 0011, decision 1), which every relay body and record
 * plaintext is read under in both clients. A text that breaks a rule throws `invalid-input` as a whole:
 *
 * - a repeated member name keeps its last value, at the place of its first occurrence, as `JSON.parse` does;
 * - a number too large for a double (`1e400`) is refused, and `-0` reads as `0`;
 * - arrays and objects nest at most `MAX_JSON_DEPTH` levels, the outermost being level 1, and a container
 *   past that is refused even when it is empty;
 * - a string or a member name with a lone surrogate is refused.
 *
 * No member name is reserved: `$serde_json::private::RawValue` is an ordinary one.
 */
export function readJson(text: string): unknown {
	if (typeof text !== "string") throw invalid("expected a JSON text")
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch {
		throw invalid("the text is not JSON")
	}
	return checkedValue(parsed)
}

/**
 * Checks every value in `parsed` with an explicit stack, so a deep text never reaches the call stack. Each slot is a
 * value and the place it sits in, so the `-0` rewrite lands in the container that holds it, and the root is held the
 * same way under a key of its own.
 */
function checkedValue(parsed: unknown): unknown {
	const root = { value: parsed }
	const pending: Slot[] = [{ container: root, key: "value", enclosing: 0 }]
	for (let slot = pending.pop(); slot !== undefined; slot = pending.pop()) {
		checkSlot(slot, pending)
	}
	return root.value
}

/** Checks one value, and when it is a container, queues the values inside it. */
function checkSlot(slot: Slot, pending: Slot[]): void {
	const value: unknown = Reflect.get(slot.container, slot.key)
	if (typeof value === "string") {
		if (!isWellFormed(value)) throw invalid("a string has a lone surrogate")
	} else if (typeof value === "number") {
		checkNumber(slot, value)
	} else if (typeof value === "object" && value !== null) {
		const level = levelBelow(slot.enclosing)
		for (const key of memberKeys(value)) {
			pending.push({ container: value, key, enclosing: level })
		}
	}
}

/** A number too large for a double is refused, and `-0` is rewritten in place as `0`. */
function checkNumber(slot: Slot, value: number): void {
	if (!Number.isFinite(value)) throw invalid("a number is too large for a double")
	if (Object.is(value, -0)) {
		Object.defineProperty(slot.container, slot.key, {
			value: 0,
			writable: true,
			enumerable: true,
			configurable: true,
		})
	}
}

/** The keys of the values inside a container: an array's indexes, or an object's member names, each checked. */
function memberKeys(container: object): string[] {
	if (Array.isArray(container)) {
		return Array.from({ length: container.length }, (_, index) => String(index))
	}
	return Object.keys(container).map((key) => {
		if (!isWellFormed(key)) throw invalid("a member name has a lone surrogate")
		return key
	})
}

/** The level of a container that `enclosing` containers hold. Past `MAX_JSON_DEPTH` it is refused before it is read. */
function levelBelow(enclosing: number): number {
	const level = enclosing + 1
	if (level > MAX_JSON_DEPTH) {
		throw invalid(`a value nests deeper than ${MAX_JSON_DEPTH} levels`)
	}
	return level
}

function invalid(message: string): SyncError {
	return new SyncError("invalid-input", message)
}
