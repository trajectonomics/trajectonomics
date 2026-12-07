import type { Encoding } from "./codec"
import type { Rng } from "./prng"

/** What an operator does to its node: set it to a new value, or remove it from its parent. */
export type Change = { readonly set: unknown } | { readonly remove: true }

export type OpCtx = {
	readonly value: unknown
	readonly rng: Rng
	readonly encoding: Encoding | undefined
	readonly json: boolean
}

export type OpFn = (ctx: OpCtx) => Change | undefined

export const isObj = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value)

/** Defines an own property, so a key such as `__proto__` stays data and never sets the prototype. */
export function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
	Object.defineProperty(target, key, {
		value,
		writable: true,
		enumerable: true,
		configurable: true,
	})
}
