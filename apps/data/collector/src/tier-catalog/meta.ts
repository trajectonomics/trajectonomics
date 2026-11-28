import { type PlanCatalog, tier } from "./types"

const SUBSCRIPTIONS = "https://dev.meta.ai/help/subscriptions/what-is-a-muse-code-subscription"

/**
 * Muse states one multiplier for each higher tier and no window, so both windows carry the figure
 * its page states.
 */
export const meta: PlanCatalog = {
	base: "Everyday Usage",
	tiers: [
		tier(
			"Everyday Usage",
			1,
			1,
			SUBSCRIPTIONS,
			"Access to Muse Ember, Muse Spark, Muse Wonder and Muse Image",
		),
		tier("High Usage", 5, 5, SUBSCRIPTIONS, "5x more usage than the Everyday Usage plan"),
		tier("Power Usage", 20, 20, SUBSCRIPTIONS, "20x more usage than the Everyday Usage plan"),
		tier("Maximum Usage", 80, 80, SUBSCRIPTIONS, "80x more usage than the Everyday Usage plan"),
	],
}
