import { type JsonValue, setField, tick } from "@trajectonomics/sync-core"
import type { Input } from "./input"
import { keyOf } from "./keys"
import type { Working } from "./state"
import type { Deps, Verdict } from "./types"

type EditInput = Extract<Input, { readonly client: "edit" }>

/** A local edit: the clock ticks to `min(atMs, nowMs)`, the field takes the value at that clock, and the record is dirty. */
export function edit(d: Working, ctx: Deps, input: EditInput): Verdict {
	const at = Math.min(input.atMs ?? ctx.nowMs, ctx.nowMs)
	writeField(d, at, input.type, input.id, input.field, input.value)
	return { verdict: "applied" }
}

/** Ticks the device clock to its next value at `at`, writes one field at that clock, and marks the record dirty. */
export function writeField(
	d: Working,
	at: number,
	type: string,
	id: string,
	field: string,
	value: JsonValue,
): void {
	const clock = tick(d.clock, at)
	const key = keyOf(type, id)
	const local = d.records.get(key) ?? { type, id, fields: {} }
	const next = setField(local, field, value, clock)
	d.clock = clock
	d.records.set(key, next)
	d.dirty.set(key, { type, id })
}
