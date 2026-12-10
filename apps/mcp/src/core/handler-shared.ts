import { machineTokenSource } from "../sync/machine-token"
import type { ReaderDeps } from "../sync/reader"
import { type RelayClient, relayClientOf } from "../sync/relay-calls"
import type { HandlerDeps } from "./handler"

export const readerDepsOf = (deps: HandlerDeps): ReaderDeps => ({
	client: clientOf(deps),
	accountId: deps.config.accountId,
	identity: deps.config.identity,
})

export const clientOf = (deps: HandlerDeps): RelayClient =>
	relayClientOf({
		origin: deps.config.relayUrl,
		...(deps.config.relayToken === undefined ? {} : { token: deps.config.relayToken }),
		...(deps.config.machineClient === undefined
			? {}
			: {
					tokenSource: machineTokenSource({
						tokenEndpoint: deps.config.machineClient.tokenEndpoint,
						clientId: deps.config.accountId,
						kid: deps.config.machineClient.kid,
						seed: deps.config.machineClient.seed,
						resource: deps.config.relayUrl,
						...(deps.fetchFn === undefined ? {} : { fetchFn: deps.fetchFn }),
						now: deps.now,
						random: deps.random,
					}),
				}),
		...(deps.fetchFn === undefined ? {} : { fetchFn: deps.fetchFn }),
	})

export const firstLine = (error: unknown): string =>
	error instanceof Error ? (error.message.split("\n")[0] ?? "unknown error") : "unknown error"

export function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
