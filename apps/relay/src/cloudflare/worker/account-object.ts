import { DurableObject } from "cloudflare:workers"
import type { Role } from "@trajectonomics/sync-core"
import { type CoreRequest, type CoreResponse, handle } from "../../core/index"
import type { SqlDb } from "../../sql/db"
import { createSqlStorage } from "../../sql/storage"
import { applyMembership, ownedCount as countOwned } from "../account-membership"
import { relayConfigOf, type WorkerConfig } from "../config"
import { ensureObjectSchema } from "../object-schema"
import { ACCOUNT_OBJECT_TABLES } from "../object-state"
import { accountObjectStorage } from "../object-storage"
import { resolvedPlan } from "../plan"
import { durableSqlDb } from "../sql"
import type { StorageScan } from "../storage-scan"
import { configFromEnv, type Env, workerRandom } from "./env"
import { scanObjectStorage } from "./object-scan"
import {
	assertOpen,
	beginRestoreOf,
	markRestoredOf,
	type RestoreGate,
	restoringAnswer,
} from "./restore-gate"
import { finishAccountRestoreOf, nameOf } from "./restore-object"

/**
 * One account: its key bundle, its generation and its space list, with each listed space's stamp (relay ADR 0002,
 * decisions 2 and 6). The shared account store runs on its SQL; this class is the glue to the runtime.
 */
export class AccountObject extends DurableObject<Env> {
	private readonly db: SqlDb = durableSqlDb(this.ctx.storage.sql)
	private readonly config: WorkerConfig
	private readonly gate: RestoreGate = { restoring: false }

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env)
		const parsed = configFromEnv(env)
		if (!parsed.ok) throw new Error(`the relay is misconfigured: ${parsed.errors.join("; ")}`)
		this.config = parsed.config
		ctx.blockConcurrencyWhile(async () => {
			ensureObjectSchema(
				ctx.storage.sql,
				(fn) => ctx.storage.transactionSync(fn),
				ACCOUNT_OBJECT_TABLES,
			)
			await finishAccountRestoreOf(ctx, env, this.db, nameOf(ctx))
		})
	}

	/** Admin restore: records the marker and aborts, so the next construction finishes it (relay ADR 0002, decision 10). */
	beginRestore(at: number) {
		return beginRestoreOf(this.ctx, this.env, "account", at, this.gate)
	}

	/** The test hook: records a marker with no bookmark, and stays closed for `holdMs` before it aborts. */
	testMarkRestored(holdMs: number) {
		return markRestoredOf(this.ctx, this.env, "account", holdMs, this.gate)
	}

	/** Runs the core on the caller's own account: `me` and `keys`. */
	async call(caller: string, request: CoreRequest): Promise<CoreResponse> {
		if (this.gate.restoring) return restoringAnswer()
		const accountId = this.accountId(caller)
		const storage = accountObjectStorage(createSqlStorage(this.db), accountId)
		return this.ctx.storage.transactionSync(
			() =>
				handle(request, {
					caller: accountId,
					now: Date.now(),
					random: workerRandom,
					plan: resolvedPlan(new Map()),
					config: relayConfigOf(this.config),
					storage,
				}).response,
		)
	}

	/** Applies one membership delivery, if its stamp is newer than the one held (relay ADR 0002, decision 6). */
	setMembership(spaceId: string, role: Role | null, epoch: number, clock: number): void {
		assertOpen(this.gate)
		const accountId = this.accountId(undefined)
		this.ctx.storage.transactionSync(() => {
			applyMembership(this.db, createSqlStorage(this.db).account(accountId), spaceId, role, {
				epoch,
				clock,
			})
		})
	}

	/** How many spaces this account owns, as its list shows them: the create cap counts these. */
	ownedCount(): number {
		assertOpen(this.gate)
		return countOwned(createSqlStorage(this.db).account(this.accountId(undefined)))
	}

	/** Counts the needles' hits in this account's storage, read-only: the canary's scan (ADR 0003, decision 4). */
	scanFor(needles: string[]): StorageScan {
		return scanObjectStorage(this.gate, this.ctx.storage.sql, needles)
	}

	/** The account this object is for: its name, which the Worker set to the caller's sub. */
	private accountId(caller: string | undefined): string {
		const name = this.ctx.id.name
		if (name === undefined) throw new Error("an account's object needs its id as its name")
		if (caller !== undefined && caller !== name)
			throw new Error(`object ${name} was asked as ${caller}`)
		return name
	}
}
