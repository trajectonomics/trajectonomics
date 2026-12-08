import type { Random } from "@trajectonomics/sync-core"
import type { Server } from "bun"
import { selfHostedPlan } from "../core/index"
import { serverError } from "../web/http"
import { defaultJwksSource } from "../web/jwks"
import { type Calls, createCalls } from "./calls"
import type { ServerConfig } from "./config"
import { type DataStore, openDataStore } from "./data-dir"
import { createHandler } from "./handler"
import { createLive, type Live, type SocketData } from "./live"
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

/** How long a stop waits for requests in flight before it closes them: Docker gives the process 10 s. */
const STOP_GRACE_MS = 8_000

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
	try {
		sweepSafely(calls)
		const server = Bun.serve<SocketData>({
			hostname: config.host,
			port: config.port,
			development: false,
			fetch: createHandler({ config, jwks: defaultJwksSource, calls, live, clock }),
			error: serverError,
			websocket: { open: live.open, close: live.close, message() {} },
		})
		live.bind(server)
		const timer = setInterval(() => sweepSafely(calls), MAINTAIN_MS)
		return relayOn(server, store, live, timer)
	} catch (error) {
		store.db.close()
		store.lock.release()
		throw error
	}
}

function relayOn(
	server: Server<SocketData>,
	store: DataStore,
	live: Live,
	timer: ReturnType<typeof setInterval>,
): Relay {
	let stopping: Promise<void> | undefined
	const shutdown = async (): Promise<void> => {
		clearInterval(timer)
		live.closeAll()
		await stopServer(server)
		const writes = writesOf(store.db)
		store.db.close()
		try {
			writeState(store.paths, writes)
		} finally {
			store.lock.release()
		}
	}
	return {
		url: server.url.origin,
		port: server.port ?? 0,
		stop: () => {
			stopping ??= shutdown()
			return stopping
		},
	}
}

/** Waits for requests in flight; whatever is still open after the grace period is closed. */
async function stopServer(server: Server<SocketData>): Promise<void> {
	const drained = server.stop()
	const force = setTimeout(() => void server.stop(true), STOP_GRACE_MS)
	try {
		await drained
	} finally {
		clearTimeout(force)
	}
}

/** A failed sweep is logged and runs again on the next tick: it must not stop the relay. */
function sweepSafely(calls: Calls): void {
	try {
		calls.sweep()
	} catch (error) {
		console.error("relay: maintenance failed; it runs again on its next tick", error)
	}
}
