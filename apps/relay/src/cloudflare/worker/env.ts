import type { Random } from "@trajectonomics/sync-core"
import { type ConfigResult, configFrom } from "../config"
import type { AccountObject } from "./account-object"
import type { SpaceObject } from "./space-object"

/** The Worker's bindings and its variables. Only the Worker holds the namespaces, so no client can reach an object. */
export type Env = {
	readonly SPACES: DurableObjectNamespace<SpaceObject>
	readonly ACCOUNTS: DurableObjectNamespace<AccountObject>
	readonly REQUESTS: RateLimit
	readonly CREATES: RateLimit
	readonly [variable: string]: unknown
}

/** The `RELAY_*` variables, read as text. Anything else in the environment is not a setting. */
export function configFromEnv(env: Env): ConfigResult {
	const vars: Record<string, string | undefined> = {}
	for (const [name, value] of Object.entries(env)) {
		if (name.startsWith("RELAY_") && typeof value === "string") vars[name] = value
	}
	return configFrom(vars)
}

/** The randomness the core draws from: the runtime's CSPRNG. */
export const workerRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length))

export const spaceStub = (env: Env, spaceId: string) =>
	env.SPACES.get(env.SPACES.idFromName(spaceId))

export const accountStub = (env: Env, accountId: string) =>
	env.ACCOUNTS.get(env.ACCOUNTS.idFromName(accountId))
