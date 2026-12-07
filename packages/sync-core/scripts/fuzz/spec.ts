/** What a leaf holds. `hex` and `b64u` are byte strings; `fixed` is the byte length it must keep. */
export type Base = "hex" | "b64u" | "text" | "int" | "bool" | "cause"

export type Kind = {
	readonly base: Base
	readonly fixed?: number
	readonly sealed: boolean
}

const KIND = /^(hex|b64u|text|int|bool|cause)(\d+)?( sealed)?$/

/** Parses a kind token such as `hex16`, `b64u sealed` or `int`. */
export function parseKind(token: string): Kind {
	const match = KIND.exec(token)
	if (match === null) throw new Error(`unknown kind "${token}"`)
	const fixed = match[2] === undefined ? undefined : Number(match[2])
	return {
		base: match[1] as Base,
		...(fixed === undefined ? {} : { fixed }),
		sealed: match[3] !== undefined,
	}
}

/**
 * A target's mutable surface. Paths use `.` and `[*]`, and a pattern covers the path it names and
 * every path below it. Inputs no pattern names are trusted and never mutated.
 */
export type Spec = {
	/** Declared kind of each leaf, by pattern. */
	readonly leaves: Readonly<Record<string, string>>
	/** Json roots: everything at or below them is mutated with the JSON operators. */
	readonly json?: readonly string[]
	/** Json roots whose own node may be retyped or nested (non-wire roots are not). */
	readonly retype?: readonly string[]
	/** Top-level inputs whose leaves get same-type operators only. */
	readonly params?: readonly string[]
	/** Arrays whose elements may be duplicated, removed, swapped or grown. */
	readonly structural?: readonly string[]
	/** Objects at or below these paths keep their key order: the bytes they are read from depend on it. */
	readonly ordered?: readonly string[]
	/** Arrays compared as multisets. */
	readonly unordered?: readonly string[]
	/** Paths excluded from mutation even under a json root or param. */
	readonly trusted?: readonly string[]
	/** A changed path under these must be refused. */
	readonly bound?: readonly string[]
	/** A mutant whose changed paths all lie under these is `free`: only typed and slow oracles apply. */
	readonly free?: readonly string[]
	/** Leaves that may be absent: a fixed-length leaf that became absent under one of these is not a broken length. */
	readonly optional?: readonly string[]
	/** Arrays whose trailing elements may be removed: a removed `X[k]` of one is a truncation, which a signed log allows. */
	readonly truncatable?: readonly string[]
}
