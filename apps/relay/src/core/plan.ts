/** What a plan allows an account (relay ADR 0001, decision 11). `sizeCap` is the most bytes a space may hold, or `null` for none. */
export type PlanStatus = { readonly covered: boolean; readonly sizeCap: number | null }

/** The plan port. The core only reads it; the hosted adapter's reconcile decides it. */
export interface PlanPort {
	statusOf(accountId: string, now: number): PlanStatus
}

/** A self-hosted relay's plan: always covered, with the cap the self-hoster sets. */
export function selfHostedPlan(sizeCap: number | null): PlanPort {
	return { statusOf: () => ({ covered: true, sizeCap }) }
}
