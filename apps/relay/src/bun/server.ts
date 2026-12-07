import type { Random } from "@trajectonomics/sync-core"
import { selfHostedPlan } from "../core/index"
import { createCalls } from "./calls"
import type { ServerConfig } from "./config"
import { openDataStore } from "./data-dir"
import { createHandler } from "./handler"
import { defaultJwksSource } from "./jwks"
import { createLive, type SocketData } from "./live"
import { releaseLock } from "./lock"
import { createSqliteStorage, writesOf } from "./sqlite"
import { writeState } from "./state"

/** A running relay: its address, and a clean stop that records the write count. */
export type Relay = {
	readonly url: string
	readonly port: number
	stop(): Promise<void>
}

export type RelayOptions = {
	readonly now?: () => number
	readonly random?: Random
}

/** Root ADR 0002 decision 11's maintenance: history, rate buckets and old deleted logs, every ten minutes. */
const MAINTAIN_MS = 10 * 60 * 1000

/** The system's randomness, used only at this edge (and in the CLI). */
export const systemRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length))

/** Starts the relay on `config`'s host and port, over the data directory. Refusals throw `RefusedError`. */
export async function startRelay(config: ServerConfig, options: RelayOptions = {}): Promise<Relay> {
	const clock = options.now ?? Date.now
	const store = openDataStore(config.dataDir)
	const storage = createSqliteStorage(store.db)
	const live = createLive()
	const calls = createCalls(store.db, storage, {
		config: { historyDays: config.historyDays, rateLimitPerHour: config.rateLimitPerHour },
		plan: selfHostedPlan(config.maxSpaceBytes),
		random: options.random ?? systemRandom,
		clock,
	})
	calls.sweep()
	const server = Bun.serve<SocketData>({
		hostname: config.host,
		port: config.port,
		fetch: createHandler({ config, jwks: defaultJwksSource, calls, live, clock }),
		websocket: { open: live.open, close: live.close, message() {} },
	})
	live.bind(server)
	const timer = setInterval(() => calls.sweep(), MAINTAIN_MS)
	let stopping: Promise<void> | undefined
	const shutdown = async (): Promise<void> => {
		clearInterval(timer)
		live.closeAll()
		await server.stop()
		const writes = writesOf(store.db)
		store.db.close()
		writeState(store.paths, writes)
		releaseLock(store.paths)
	}
	return {
		url: server.url.origin,
		port: server.port ?? config.port,
		stop: () => {
			stopping ??= shutdown()
			return stopping
		},
	}
}
