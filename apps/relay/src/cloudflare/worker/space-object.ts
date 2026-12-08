import { DurableObject } from "cloudflare:workers"
import type { CoreRequest, CoreResponse, Outcome } from "../../core/index"
import type { SqlDb } from "../../sql/db"
import { coreRequestOf, responseOf } from "../../web/http"
import type { LapseGate } from "../billing/plan-source"
import { billingFrom } from "../billing/settings"
import { billingWiring } from "../billing/wiring"
import type { WorkerConfig } from "../config"
import { tableExists } from "../object-state"
import type { PlanSource } from "../plan"
import { durableSqlDb } from "../sql"
import type { StorageScan } from "../storage-scan"
import { runObjectAlarm } from "./alarm"
import { configFromEnv, type Env, relayVarsOf } from "./env"
import { scanObjectStorage } from "./object-scan"
import { beginRestoreOf, markRestoredOf, type RestoreGate, restoringAnswer } from "./restore-gate"
import { finishSpaceRestoreOf, nameOf } from "./restore-object"
import { migrateSpace, runCall, type SpaceHost, storageOf } from "./run"
import { acceptLive, closeEverySocket } from "./sockets"

const LIVE = /^\/v1\/spaces\/([0-9a-f]{32})\/live$/

/**
 * One space: its tables, its membership outbox, its live sockets and its maintenance alarm (relay ADR 0002,
 * decisions 2, 6, 7 and 8). The logic lives in `src/cloudflare/`; this class is the glue to the runtime.
 */
export class SpaceObject extends DurableObject<Env> {
	private readonly db: SqlDb = durableSqlDb(this.ctx.storage.sql)
	private readonly config: WorkerConfig
	private readonly plans: PlanSource
	private readonly lapses: LapseGate | undefined
	private readonly healed = new Set<string>()
	private readonly gate: RestoreGate = { restoring: false }

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env)
		const parsed = configFromEnv(env)
		if (!parsed.ok) throw new Error(`the relay is misconfigured: ${parsed.errors.join("; ")}`)
		this.config = parsed.config
		const billing = billingFrom(relayVarsOf(env))
		if (!billing.ok) throw new Error(`the relay is misconfigured: ${billing.errors.join("; ")}`)
		// RELAY_TEST_HOOKS=1 (tests only) reads the plan on every call, so a test sees a change at once.
		const { RELAY_TEST_HOOKS: testHooks } = relayVarsOf(env)
		const cached = testHooks !== "1"
		const wiring = billingWiring(env.BILLING, billing.settings, this.config.maxSpaceBytes, cached)
		this.plans = wiring.plans
		this.lapses = wiring.lapses
		ctx.blockConcurrencyWhile(async () => {
			if (tableExists(this.db, "spaces")) migrateSpace(this.host())
			await finishSpaceRestoreOf(ctx, env, this.db, nameOf(ctx))
		})
	}

	/** Admin restore: records the marker and aborts, so the next construction finishes it (relay ADR 0002, decision 10). */
	beginRestore(at: number) {
		return beginRestoreOf(this.ctx, this.env, "space", at, this.gate)
	}

	/** The test hook: records a marker with no bookmark, and stays closed for `holdMs` before it aborts. */
	testMarkRestored(holdMs: number) {
		return markRestoredOf(this.ctx, this.env, "space", holdMs, this.gate)
	}

	/** Calls the core on a space, as the Worker sends it: the caller is the Worker's, and so is the space. */
	async call(caller: string, spaceId: string, request: CoreRequest): Promise<CoreResponse> {
		if (this.gate.restoring) return restoringAnswer()
		return (await this.run(caller, spaceId, request)).response
	}

	/** Counts the needles' hits in this space's storage, read-only: the canary's scan (ADR 0003, decision 4). */
	scanFor(needles: string[]): StorageScan {
		return scanObjectStorage(this.gate, this.ctx.storage.sql, needles)
	}

	/** Only the live socket reaches here: the Worker has set `x-relay-caller` on it. */
	override async fetch(request: Request): Promise<Response> {
		if (this.gate.restoring) return responseOf(restoringAnswer())
		const caller = request.headers.get("x-relay-caller")
		if (caller === null) throw new Error("a live socket came without its caller")
		const core = await coreRequestOf(request)
		if (core instanceof Response) return core
		const spaceId = LIVE.exec(core.path)?.[1]
		if (spaceId === undefined) throw new Error(`not a live path: ${core.path}`)
		return acceptLive(this.ctx, caller, await this.run(caller, spaceId, core))
	}

	/** Client messages are ignored: the socket only receives. */
	override webSocketMessage(_socket: WebSocket, _message: string | ArrayBuffer): void {}

	override async alarm(): Promise<void> {
		if (this.gate.restoring) return
		await runObjectAlarm({
			ctx: this.ctx,
			env: this.env,
			db: this.db,
			config: this.config,
			plans: this.plans,
			lapses: this.lapses,
			closeSockets: () => closeEverySocket(this.ctx),
			storageFor: (spaceId) => storageOf(this.host(), spaceId),
		})
	}

	private run(caller: string, spaceId: string, request: CoreRequest): Promise<Outcome> {
		return runCall(this.host(), caller, spaceId, request)
	}

	private host(): SpaceHost {
		return {
			ctx: this.ctx,
			db: this.db,
			config: this.config,
			plans: this.plans,
			healed: this.healed,
		}
	}
}
