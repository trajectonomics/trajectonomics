import type { GuardState } from "../guard"
import type { Env } from "./env"

/** How long an object waits for its guard before it refuses to serve (relay ADR 0002, decision 10). */
export const GUARD_TIMEOUT_MS = 10_000

export type GuardKind = "space" | "account"

/** The guard for one space or account. */
export function guardOf(env: Env, kind: GuardKind, id: string) {
	return env.GUARDS.get(env.GUARDS.idFromName(`${kind}:${id}`))
}

/** The guard's state. A timeout or an error throws, so the object refuses to serve rather than risk the old generation. */
export function readGuard(env: Env, kind: GuardKind, id: string): Promise<GuardState> {
	return withTimeout(guardOf(env, kind, id).state(), GUARD_TIMEOUT_MS)
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let fail: (error: Error) => void = () => {}
	const timer = setTimeout(() => fail(new Error(`the guard did not answer within ${ms} ms`)), ms)
	const limit = new Promise<never>((_, reject) => {
		fail = reject
	})
	return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}
