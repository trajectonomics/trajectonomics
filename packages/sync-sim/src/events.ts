import type { JsonValue } from "@trajectonomics/sync-core"

/**
 * One event a tick runs: plain JSON, with its tick and kind and every choice it makes (the record, the
 * value, the device), so a trace replays without the generator. A new kind gets a member here and an
 * entry in the executor table in `execute.ts`.
 */
export type Leg = { readonly account: string; readonly amount: string; readonly currency: string }

export type Edit =
	| { readonly op: "set"; readonly field: string; readonly value: JsonValue }
	| { readonly op: "delete" }
	| {
			readonly op: "txn"
			readonly date: string
			readonly memo: string
			readonly legs: readonly Leg[]
	  }

type Base<K extends string> = { readonly tick: number; readonly kind: K }
type OnDevice<K extends string> = Base<K> & { readonly device: number }
type OnSpace<K extends string> = Base<K> & { readonly space: number }
type OnRecord<K extends string> = OnSpace<K> & { readonly type: string; readonly id: string }

export type Event =
	| (OnDevice<"edit"> & OnRecord<"edit"> & { readonly edit: Edit })
	| (OnRecord<"tie"> & {
			readonly field: string
			readonly first: number
			readonly second: number
			readonly values: readonly [string, string]
	  })
	| (OnDevice<"restore"> & OnSpace<"restore"> & { readonly toTick: number })
	| (OnDevice<"push"> & OnSpace<"push">)
	| (OnDevice<"pull"> & OnSpace<"pull">)
	| (OnDevice<"sync-device"> & OnSpace<"sync-device">)
	| OnDevice<"online">
	| OnDevice<"offline">
	| OnDevice<"crash">
	| OnDevice<"clone">
	| (OnDevice<"drift"> & { readonly ms: number })
	| (OnDevice<"decide"> & { readonly approve: boolean })
	| Base<"idle">

export type EventKind = Event["kind"]

/** The event of one kind, for an executor that takes just that member. */
export type EventOf<K extends EventKind> = Extract<Event, { readonly kind: K }>

export const EVENT_KINDS: readonly EventKind[] = [
	"edit",
	"tie",
	"restore",
	"push",
	"pull",
	"offline",
	"online",
	"crash",
	"clone",
	"drift",
	"decide",
	"sync-device",
	"idle",
]
