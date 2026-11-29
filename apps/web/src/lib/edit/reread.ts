/**
 * The body of `POST /reread`: nothing, or the inputs of the allowance reads, or the paths and seed of the chance reads, or
 * one Market path to read live. The server keeps the inputs with the Snapshot's parameters and reads again; nothing is
 * written to the ledger. A strict schema, so no other field is accepted ([ADR 0008](../../../docs/adr/0008-the-dashboard-edits-scenarios-through-traj-on-loopback.md)).
 */
import { z } from "zod"
import { allowancePlan } from "../snapshot/allowance-params"
import { breakdownRequest } from "../snapshot/breakdown"
import { chanceInputs } from "../snapshot/chance-params"
import { pathRequest } from "../snapshot/paths"
import { pnlMonthRequest } from "../snapshot/pnl-month"
import { planName } from "./fields"

/**
 * A reread: `{}` reads again as it is; `allowances` states the inputs of the allowance reads, null clears them; `chance`
 * states the paths and the seed of the chance reads (web ADR 0018). `path` reads one Market path with the plan and its
 * index and nothing else, and answers that one read, not the Snapshot (web ADR 0020). `breakdown` reads one Reporting
 * year's months the same way (web ADR 0036), and `pnlMonth` reads one month's P&L (web ADR 0033). `addPlan` adds a
 * plan the ledger holds to the plans the Snapshot projects, and writes nothing (web ADR 0023). Each of the reads is
 * sent alone, never with another field.
 */
export const rereadSchema = z
	.strictObject({
		allowances: allowancePlan.nullable().optional(),
		chance: chanceInputs.optional(),
		path: pathRequest.optional(),
		breakdown: breakdownRequest.optional(),
		pnlMonth: pnlMonthRequest.optional(),
		addPlan: planName.optional(),
	})
	.refine((body) => {
		const alone = [
			body.path !== undefined,
			body.breakdown !== undefined,
			body.pnlMonth !== undefined,
			body.addPlan !== undefined,
		].filter(Boolean).length
		if (alone > 1) return false
		if (alone === 1) return body.allowances === undefined && body.chance === undefined
		return true
	}, "a path, a breakdown, a P&L month and a plan to add are each sent alone")

/** One reread request, parsed. */
export type Reread = z.infer<typeof rereadSchema>
