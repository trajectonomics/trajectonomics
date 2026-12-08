import type { OpFn } from "./ops-types"

const DEEP = 5000
const NUMERIC_TEXT = /^-?\d+(\.\d+)?$/

/** The values a node may be retyped to: a fixed set, plus the numeric-string twin of a number or back. */
function retypeOptions(value: unknown): unknown[] {
	const options: unknown[] = [null, true, 0, "", [], {}]
	if (typeof value === "number") options.push(String(value))
	if (typeof value === "string" && NUMERIC_TEXT.test(value)) options.push(Number(value))
	return options
}

function nest(value: unknown): unknown {
	let out = value
	for (let i = 0; i < DEEP; i++) out = [out]
	return out
}

/** Retyping and deep nesting, on any node the spec lets the json operators reach. */
export const SHAPE_OPS: Readonly<Record<string, OpFn>> = {
	retype: ({ value, rng }) => ({
		set: rng.pick(retypeOptions(value)),
	}),
	"deep-nest": ({ value }) => ({ set: nest(value) }),
}
