import type { Rng } from "./prng"

/** A text operator: the string in, the mutated string out (or `undefined` when it does not apply). */
export type TextOp = (text: string, rng: Rng) => string | undefined

function insertAt(text: string, index: number, piece: string): string {
	return text.slice(0, index) + piece + text.slice(index)
}

const REPLACEMENTS = ["x", "0", "-", " ", "Z"]

/** Text operators on a free-text leaf: normalisation, combining marks, surrogates, length and zero-width characters. */
export const TEXT_OPS: Readonly<Record<string, TextOp>> = {
	nfd: (text) => {
		const nfd = text.normalize("NFD")
		return nfd === text ? `${text}\u0301` : nfd
	},
	combining: (text, rng) =>
		insertAt(text, rng.int(text.length + 1), rng.pick(["\u0301", "\u0e48"])),
	surrogate: (text, rng) =>
		insertAt(text, rng.int(text.length + 1), rng.pick(["\ud800", "\udc00"])),
	empty: (text) => (text === "" ? undefined : ""),
	grow: (text) => `${text}${"a".repeat(70000)}`,
	replace: (text, rng) => {
		if (text === "") return undefined
		const chars = Array.from(text)
		chars[rng.int(chars.length)] = rng.pick(REPLACEMENTS) as string
		return chars.join("")
	},
	"zero-width": (text, rng) =>
		insertAt(text, rng.int(text.length + 1), rng.pick(["\ufeff", "\u200b"])),
}

/** Text-level operators on a byte leaf under a json root: the spelling is broken, not the bytes. */
export const TEXT_LEVEL_OPS: Readonly<Record<string, TextOp>> = {
	"text-upper": (text) => {
		const upper = text.toUpperCase()
		return upper === text ? undefined : upper
	},
	"text-invalid": (text, rng) =>
		insertAt(text, rng.int(text.length + 1), rng.pick(["g", "=", "+", "/"])),
	"text-drop": (text, rng) => {
		if (text === "") return undefined
		const index = rng.int(text.length)
		return text.slice(0, index) + text.slice(index + 1)
	},
}

const BOUNDARY_INTS = [
	-1,
	0,
	1,
	2 ** 31 - 1,
	2 ** 31,
	2 ** 32 - 1,
	2 ** 32,
	2 ** 53 - 1,
	2 ** 53,
	2 ** 53 + 2,
	1e308,
	Number.POSITIVE_INFINITY,
	-0,
	0.5,
]

/** Integer operators: a boundary value, or a small step from the current one. */
export const INT_OPS: Readonly<Record<string, (value: number, rng: Rng) => number>> = {
	"int-boundary": (value, rng) => rng.pick([...BOUNDARY_INTS, value + 1, value - 1]),
	"int-nudge": (value, rng) => value + rng.pick([1, -1, 2, -2, 3, -3]),
}
