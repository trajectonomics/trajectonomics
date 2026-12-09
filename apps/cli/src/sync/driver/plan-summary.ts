import { type JsonValue, memberOf, validateShareRecord } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { isAppError } from "../../errors"
import { balanceOf } from "../../report/balance"
import type { Ledger } from "../../store/types"
import { readSpace } from "../store/tables"
import { loadSpace } from "./load"
import { fieldOf, shareValues } from "./record-values"
import { liveEdits } from "./revive"
import { depsOf, type Session } from "./session"
import { editSpace, liveRecord } from "./shared"

/** The month summary type (ADR 0010, decision 6), as this CLI names it: sync-core exports no constant for it. */
export const MONTH_SUMMARY = "openjot.month-summary"

/** The plan summary type (ADR 0010, decision 6). */
export const PLAN_SUMMARY = "openretire.plan-summary"

/** The two summary types a summary space can switch on, in the order every list of them states (ADR 0010, decision 6). */
export const SUMMARY_TYPES: readonly string[] = [MONTH_SUMMARY, PLAN_SUMMARY]

/** The fields the plan summary carries, and no others (ADR-0095 §12, decision D13). */
export type PlanSummaryValues = {
	readonly as_of: string
	readonly currency: string
	readonly net_worth: string
}

/** Why no plan summary could be taken from a ledger. */
export type PlanSummaryReason = "no-net-worth" | "several-currencies"

/** What `planSummaryOf` took from a ledger: its values, or the reason there are none. */
export type PlanSummary =
	| { readonly ok: true; readonly values: PlanSummaryValues }
	| { readonly ok: false; readonly reason: PlanSummaryReason }

/** Why a summary duty wrote nothing, beyond the reasons `planSummaryOf` gives. */
export type SummaryDutyReason = PlanSummaryReason | "unchanged" | "invalid"

/** One plan-summary duty a push ran: its space, whether it wrote, and why not when it did not. */
export type SummaryDuty = {
	readonly spaceId: string
	readonly written: boolean
	readonly reason: SummaryDutyReason | null
}

/**
 * The plan summary of a ledger at `today` (ADR-0095 §12): the net worth `balance` reports at that date,
 * written only when it is stated in exactly one currency. A balance the ledger cannot state, or that
 * leaves the safe range, is `no-net-worth`, as on an empty ledger.
 */
export function planSummaryOf(ledger: Ledger, today: string): PlanSummary {
	const result = balanceOf(ledger, { asOf: today })
	if (isAppError(result)) return { ok: false, reason: "no-net-worth" }
	const totals = result.netWorth
	if (totals === null || totals.length === 0) return { ok: false, reason: "no-net-worth" }
	if (totals.length > 1) return { ok: false, reason: "several-currencies" }
	const total = totals[0]
	if (total === undefined) return { ok: false, reason: "no-net-worth" }
	return {
		ok: true,
		values: { as_of: today, currency: total.currency, net_worth: total.amount },
	}
}

/**
 * The plan-summary duty in one space (ADR-0095 §12, duty 3): undefined where the space is not a summary
 * space this account owns with the plan summary switched on, or where the space is deleted. Elsewhere it
 * writes the ledger's plan summary when it differs from the live record, reviving a tombstone, and says
 * why it wrote nothing when it did not. `stop_work` and `safety_net_months` are never written or touched.
 */
export async function writePlanSummary(
	session: Session,
	spaceId: string,
): Promise<SummaryDuty | AppError | undefined> {
	const row = readSpace(session.db, spaceId)
	if (row === null || row.kind !== "summary") return undefined
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return undefined
	if (memberOf(loaded.state.logState, session.keys.accountId)?.role !== "owner") return undefined
	const listed = fieldOf(liveRecord(session.db, spaceId, "sync.space", "space"), "summaries")
	if (!Array.isArray(listed) || !listed.includes(PLAN_SUMMARY)) return undefined
	return writeNow(session, spaceId)
}

async function writeNow(session: Session, spaceId: string): Promise<SummaryDuty | AppError> {
	if (session.readLedger === undefined) return unwritten(spaceId, "no-net-worth")
	const ledger = session.readLedger()
	if (isAppError(ledger)) return unwritten(spaceId, "no-net-worth")
	const today = new Date(session.now()).toISOString().slice(0, 10)
	const taken = planSummaryOf(ledger, today)
	if (!taken.ok) return unwritten(spaceId, taken.reason)
	if (!validateShareRecord(PLAN_SUMMARY, "plan", taken.values).ok) {
		return unwritten(spaceId, "invalid")
	}
	const current = shareValues(liveRecord(session.db, spaceId, PLAN_SUMMARY, "plan"))
	const changed: Record<string, JsonValue> = {}
	for (const [field, value] of Object.entries(taken.values)) {
		if (current?.[field] !== value) changed[field] = value
	}
	if (Object.keys(changed).length === 0) return unwritten(spaceId, "unchanged")
	const written = await editSpace(
		session,
		spaceId,
		liveEdits(session.db, spaceId, PLAN_SUMMARY, "plan", changed),
	)
	if (isAppError(written)) return written
	return { spaceId, written: true, reason: null }
}

function unwritten(spaceId: string, reason: SummaryDutyReason): SummaryDuty {
	return { spaceId, written: false, reason }
}
