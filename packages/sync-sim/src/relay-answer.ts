import {
	applyMembership,
	DEFAULT_CONFIG,
	type Deps,
	handle,
	selfHostedPlan,
} from "@trajectonomics/relay/core"
import { BASE_MS, TICK_MS } from "./constants"
import type { Relay, Reply, Request } from "./relay"

const PLAN = selfHostedPlan(null)

/** The relay's clock: tick N is `BASE_MS + N` minutes. The relay keeps no drift of its own. */
const timeOf = (tick: number): number => BASE_MS + tick * TICK_MS

/**
 * Answers one request with the protocol core, applies the membership the core changed, and counts the
 * answer: a 409 is a conflict, and a 200 push is written.
 */
export function handleRelay(relay: Relay, request: Request, tick: number): Reply {
	const deps: Deps = {
		caller: request.author,
		now: timeOf(tick),
		random: relay.random,
		plan: PLAN,
		config: DEFAULT_CONFIG,
		storage: relay.storage,
	}
	const call = {
		method: request.method,
		path: request.path,
		query: request.query,
		body: request.body,
	}
	const outcome = handle(call, deps)
	applyMembership(relay.storage, outcome.effects)
	const status = outcome.response.status
	if (status === 409) relay.counts.conflicts += 1
	if (status === 200 && isPush(request)) relay.written.add(request.id)
	const generation = outcome.response.headers?.["Sync-Generation"] ?? null
	return { id: request.id, status, body: outcome.response.body, generation }
}

function isPush(request: Request): boolean {
	return request.method === "POST" && request.path.endsWith("/push")
}
