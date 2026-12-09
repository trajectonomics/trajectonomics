import type { SpaceState } from "../sync/store"

/** A tool call that cannot be answered as asked. The handler renders it as a tool error, not a protocol error. */
export class ToolProblem extends Error {}

export type Buckets = Map<string, bigint>

export const bucketOf = (buckets: Buckets, key: string): bigint => buckets.get(key) ?? 0n

export const one = (spaces: readonly SpaceState[]): SpaceState => {
	const state = spaces[0]
	if (state === undefined) throw new ToolProblem("no space is synced yet")
	return state
}

export const keyOf = (a: string, b: string): string => JSON.stringify([a, b])
export const signedOf = (type: string, minor: bigint): bigint =>
	type === "expense" ? minor : -minor

export function argsOf(args: unknown): Readonly<Record<string, unknown>> {
	if (args === undefined || args === null) return {}
	if (typeof args !== "object" || Array.isArray(args))
		throw new ToolProblem("tool arguments must be an object")
	return args as Record<string, unknown>
}

export const textOf = (value: unknown): string => (typeof value === "string" ? value : "")

export function monthOf(input: Readonly<Record<string, unknown>>): string | undefined {
	const month = textOf(input["month"])
	if (month === "") return undefined
	if (!/^\d{4}-\d{2}$/.test(month)) throw new ToolProblem("month is YYYY-MM")
	return month
}

export function idOf(input: Readonly<Record<string, unknown>>): string {
	const id = textOf(input["id"])
	if (id === "") throw new ToolProblem("id is required")
	return id
}

export function limitOf(input: Readonly<Record<string, unknown>>): number {
	const value = input["limit"]
	if (value === undefined) return 20
	if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
		throw new ToolProblem("limit is a positive integer")
	return Math.min(value, 100)
}
