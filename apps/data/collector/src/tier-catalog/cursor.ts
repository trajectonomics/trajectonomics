import { type PlanCatalog, tier } from "./types"

const PRICING = "https://docs.grok.com/build/agents-window/models-and-pricing"
// Grok Build's page was read on its own day, after the rest of the catalogue.
const READ = "2026-12-01"

/** Grok Build states a usage pool, not a 5-hour figure, so only its weekly multiplier is known. */
export const cursor: PlanCatalog = {
	base: "Plus",
	tiers: [
		tier("Plus", null, 1, PRICING, "Plus | Base", READ),
		tier("Premium", null, 4, PRICING, "Everything in Plus, with 4x the usage.", READ),
		tier("Super", null, 15, PRICING, "Everything in Premium, with 15x Plus usage", READ),
		tier("Ultra", null, 50, PRICING, "Everything in Super, with 50x Plus usage", READ),
	],
}
