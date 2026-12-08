import { DurableObject } from "cloudflare:workers"
import { beginGuard, clearGuard, ensureGuardSchema, type GuardState, guardStateOf } from "../guard"
import type { Env } from "./env"

/**
 * One guard per space or account, named `space:<id>` or `account:<id>`: the restore count and the marker a restore
 * has written (relay ADR 0002, decision 10). It holds nothing else, so a restore can't reach it through the data.
 */
export class GuardObject extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env)
		ctx.blockConcurrencyWhile(async () => ensureGuardSchema(ctx.storage.sql))
	}

	state(): GuardState {
		return guardStateOf(this.ctx.storage.sql)
	}

	/** Raises the count and writes the marker in one write; returns the new count. */
	begin(generation: string): number {
		return beginGuard(this.ctx.storage.sql, generation)
	}

	/** Drops the marker, once its object has finished the restore. */
	clear(): void {
		clearGuard(this.ctx.storage.sql)
	}
}
