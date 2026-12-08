import type { Random } from "@trajectonomics/sync-core"
import type { BillingDb } from "../billing/db"
import { type ConfigResult, configFrom } from "../config"
import type { AccountObject } from "./account-object"
import type { GuardObject } from "./guard-object"
import type { SpaceObject } from "./space-object"

/** The Worker's bindings and its variables. Only the Worker holds the namespaces, so no client can reach an object. */
export type Env = {
	readonly SPACES: DurableObjectNamespace<SpaceObject>
	readonly ACCOUNTS: DurableObjectNamespace<AccountObject>
	readonly GUARDS: DurableObjectNamespace<GuardObject>
	readonly REQUESTS: RateLimit
	readonly CREATES: RateLimit
	/** The billing D1 database (`traj-relay`, relay ADR 0002, decision 9). */
	readonly BILLING: BillingDb
	/** Secrets, set with `wrangler secret put`: Polar's API token and the webhook's signing secret. */
	readonly POLAR_TOKEN?: string
	readonly POLAR_WEBHOOK_SECRET?: string
	/** A secret, set only for a restore drill; without it the admin routes answer 404. */
	readonly ADMIN_TOKEN?: string
	readonly [variable: string]: unknown
}

/** The `RELAY_*` variables, read as text. Anything else in the environment is not a setting. */
export function relayVarsOf(env: Env): Record<string, string | undefined> {
	const vars: Record<string, string | undefined> = {}
	for (const [name, value] of Object.entries(env)) {
		if (name.startsWith("RELAY_") && typeof value === "string") vars[name] = value
	}
	return vars
}

export function configFromEnv(env: Env): ConfigResult {
	return configFrom(relayVarsOf(env))
}

/** The randomness the core draws from: the runtime's CSPRNG. */
export const workerRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length))

export const spaceStub = (env: Env, spaceId: string) =>
	env.SPACES.get(env.SPACES.idFromName(spaceId))

export const accountStub = (env: Env, accountId: string) =>
	env.ACCOUNTS.get(env.ACCOUNTS.idFromName(accountId))
