import type { Random, Role } from "@trajectonomics/sync-core"
import type { PlanPort } from "./plan"
import type { Storage } from "./ports"

/** A request the adapter has parsed: the body is JSON, or `undefined` when there was none. */
export type CoreRequest = {
	readonly method: string
	readonly path: string
	readonly query: Readonly<Record<string, string>>
	readonly body: unknown
}

export type CoreResponse = {
	readonly status: number
	readonly body?: unknown
	readonly headers?: Readonly<Record<string, string>>
}

/** What the adapter does for the core: the hosted relay crosses objects to do it. */
export type Effect =
	| {
			readonly kind: "membership"
			readonly account_id: string
			readonly space_id: string
			readonly role: Role | null
	  }
	| { readonly kind: "moved"; readonly space_id: string; readonly seq: number }
	| { readonly kind: "log"; readonly space_id: string; readonly n: number }
	| { readonly kind: "closed"; readonly space_id: string }
	| { readonly kind: "subscribe"; readonly space_id: string }

export type Outcome = { readonly response: CoreResponse; readonly effects: readonly Effect[] }

export type RelayConfig = { readonly historyDays: number; readonly rateLimitPerHour: number }

export const DEFAULT_CONFIG: RelayConfig = { historyDays: 30, rateLimitPerHour: 10000 }

export type Deps = {
	readonly caller: string
	readonly now: number
	readonly random: Random
	readonly plan: PlanPort
	readonly config: RelayConfig
	readonly storage: Storage
}

export const reply = (status: number, body?: unknown): CoreResponse =>
	body === undefined ? { status } : { status, body }

/** An error answer: `{error, ...detail}`, as every error body is (relay ADR 0001, decision 5). */
export const refuse = (
	status: number,
	error: string,
	detail: Readonly<Record<string, unknown>> = {},
): CoreResponse => ({ status, body: { error, ...detail } })

export const rejected = (
	problem: string,
	detail: Readonly<Record<string, unknown>> = {},
): CoreResponse => refuse(422, "rejected", { problem, ...detail })

/** A body that fails its wire validator: `400` with sync-core's code and the field it names. */
export const badRequest = (failure: {
	readonly code: string
	readonly field: string
}): CoreResponse => refuse(400, "bad-request", { code: failure.code, field: failure.field })

export const outcomeOf = (response: CoreResponse, effects: readonly Effect[] = []): Outcome => ({
	response,
	effects,
})
