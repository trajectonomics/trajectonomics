import { ONE_PLAN_MVP } from "../mvp"
import { START_WORDS as W } from "./words"

/** Where the Accounts screen goes next, and whether a second-plan offer is the one primary action. */
export interface Forward {
	readonly next: {
		readonly label: string
		readonly href: "/plans/new/" | "/"
		readonly primary: boolean
	}
	readonly skip: { readonly label: string; readonly href: "/" } | null
}

/**
 * The links after the accounts: a first plan (or another plan) while the Dashboard offers one, else the Overview
 * alone. `hasAccounts` makes Next the primary action once there is something to plan with.
 */
export function forwardOf(planCount: number, hasAccounts: boolean): Forward {
	// One-plan MVP: while ONE_PLAN_MVP is on, a plan already in the ledger leaves no second-plan offer (web ADR 0051).
	const offerPlan = !ONE_PLAN_MVP || planCount === 0
	if (offerPlan) {
		return {
			next: { label: W.next, href: "/plans/new/", primary: hasAccounts },
			skip: { label: W.skip, href: "/" },
		}
	}
	return { next: { label: W.overview, href: "/", primary: true }, skip: null }
}
