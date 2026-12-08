import type { Spec } from "./spec"
import type { Vectors } from "./vectors"

export type Inputs = Record<string, unknown>
export type Answer = Record<string, unknown>

/** An input a target may start from. It becomes a seed only when the target accepts it. */
export type Candidate = { readonly name: string; readonly input: Inputs }

/**
 * One vector operation under fuzz. `refused` is the answer shape that means "no": a seed must not be
 * refused, and a bound mutant must be. `run` replaces the vector operation for a derived check.
 */
export type Target = {
	readonly name: string
	readonly op: string
	readonly spec: Spec
	readonly candidates: (vectors: Vectors) => readonly Candidate[]
	readonly refused: (answer: Answer) => boolean
	readonly neverThrows?: boolean
	readonly costly?: boolean
	readonly argon2?: boolean
	readonly run?: (input: Inputs) => Promise<Answer>
	readonly invariant?: (input: Inputs, answer: Answer) => string | undefined
}

/** A refusal that is an answer field with a given value, such as `valid: false`. */
export const refusedWhen =
	(field: string, value: unknown) =>
	(answer: Answer): boolean =>
		answer[field] === value

/** A refusal that is an `error` answer. */
export const refusedByError = (answer: Answer): boolean => "error" in answer

/** A refusal that is an `error` answer, or any answer whose field has a given value. */
export const errorOr =
	(field: string, value: unknown) =>
	(answer: Answer): boolean =>
		"error" in answer || answer[field] === value
