import { type PlanPrice, plan } from "./types"

const PRICING = "https://grok.com/pricing"
// Grok Build's page was read on its own day, after the rest of the catalogue.
const READ = "2026-12-01"

/** Grok Build's four subscription tiers, each with the monthly price its page states. */
export const cursor: readonly PlanPrice[] = [
	plan("Plus", 8, PRICING, "$8/month", READ),
	plan("Premium", 30, PRICING, "$30/month", READ),
	plan("Super", 100, PRICING, "$100/month", READ),
	plan("Ultra", 200, PRICING, "$200/month", READ),
]
