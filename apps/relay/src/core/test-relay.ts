import { createMemoryStorage, type MemoryStorage } from "../memory/index"
import { handle } from "./handle"
import { applyMembership } from "./membership"
import { type PlanPort, selfHostedPlan } from "./plan"
import { type CoreRequest, DEFAULT_CONFIG, type Effect, type RelayConfig } from "./request"
import { counterRandom, NOW } from "./test-people"

/** The answer of one call, with its effects applied the way the adapter applies them. */
export type Reply = {
	readonly status: number
	readonly body: unknown
	readonly headers: Readonly<Record<string, string>>
	readonly effects: readonly Effect[]
}

export type RelayOptions = {
	readonly now?: number
	readonly plan?: PlanPort
	readonly config?: Partial<RelayConfig>
	readonly storage?: MemoryStorage
}

export type Relay = ReturnType<typeof makeRelay>

/** A relay over one memory store. `send` runs a call as `caller`; `clock` and `setPlan` change what it sees. */
export function makeRelay(options: RelayOptions = {}) {
	const clock = { now: options.now ?? NOW }
	const planBox: { plan: PlanPort } = { plan: options.plan ?? selfHostedPlan(null) }
	const storage = options.storage ?? createMemoryStorage()
	const random = counterRandom()
	const config: RelayConfig = { ...DEFAULT_CONFIG, ...options.config }
	const send = (
		caller: string,
		method: string,
		path: string,
		body?: unknown,
		query: Readonly<Record<string, string>> = {},
	): Reply => {
		const request: CoreRequest = { method, path, query, body }
		const outcome = handle(request, {
			caller,
			now: clock.now,
			random,
			plan: planBox.plan,
			config,
			storage,
		})
		applyMembership(storage, outcome.effects)
		return {
			status: outcome.response.status,
			body: outcome.response.body,
			headers: outcome.response.headers ?? {},
			effects: outcome.effects,
		}
	}
	return {
		storage,
		clock,
		config,
		send,
		setPlan: (plan: PlanPort) => {
			planBox.plan = plan
		},
	}
}

/** A plan that gives every account the same answer. */
export const planOf = (covered: boolean, sizeCap: number | null = null): PlanPort => ({
	statusOf: () => ({ covered, sizeCap }),
})
