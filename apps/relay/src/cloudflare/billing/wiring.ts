import { freePlan, type PlanSource } from "../plan"
import type { BillingDb } from "./db"
import { type LapseGate, lapseGate, polarPlan } from "./plan-source"
import type { BillingSettings } from "./settings"

/** The plan source and lapse gate a space object runs with. With billing off, every account is covered and no lapse exists. */
export function billingWiring(
	db: BillingDb,
	settings: BillingSettings,
	maxSpaceBytes: number,
	cached: boolean,
): { readonly plans: PlanSource; readonly lapses: LapseGate | undefined } {
	if (settings.paidFrom === undefined) return { plans: freePlan(maxSpaceBytes), lapses: undefined }
	return {
		plans: polarPlan(db, settings, maxSpaceBytes, cached),
		lapses: lapseGate(db, settings),
	}
}
