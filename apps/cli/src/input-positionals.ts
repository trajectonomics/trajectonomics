import type { Leaf } from "./command"
import { type AppError, fail } from "./errors"
import { isVariadic } from "./flags"
import { PROGRAM_NAME } from "./program-name"

/** Maps positional words onto the leaf's positional fields; the last may take all the rest. */
export function fillPositionals(
	leaf: Leaf,
	words: readonly string[],
	path: readonly string[],
): Record<string, unknown> | AppError {
	const last = leaf.positionals.at(-1)
	const variadic = last !== undefined && isVariadic(leaf.input, last)
	if (!variadic && words.length > leaf.positionals.length) {
		return fail("invalid_input", {
			message: `Unexpected argument: ${words[leaf.positionals.length]}`,
			hint: `Run "${PROGRAM_NAME} help ${path.join(" ")}" to see its input.`,
		})
	}
	return assign(leaf, words, variadic)
}

function assign(leaf: Leaf, words: readonly string[], variadic: boolean): Record<string, unknown> {
	const fields: Record<string, unknown> = {}
	const lastIndex = leaf.positionals.length - 1
	for (const [index, name] of leaf.positionals.entries()) {
		const value = variadic && index === lastIndex ? words.slice(index) : words[index]
		// An empty list means "not given", so a schema default can apply.
		const given = Array.isArray(value) ? value.length > 0 : value !== undefined
		if (given) fields[name] = value
	}
	return fields
}
