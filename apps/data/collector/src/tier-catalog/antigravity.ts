import { type PlanCatalog, tier } from "./types"

const PLANS = "https://antigravity.google/docs/plans"
const ULTRA_QUOTA = "https://support.google.com/googleone/answer/16286513?hl=en"
const SUBSCRIPTIONS = "https://gemini.google/us/subscriptions/"

/**
 * Google states Ultra's quota as a multiple of the Pro plan's: 5x or 20x, the same two figures
 * its subscription names carry.
 */
export const antigravity: PlanCatalog = {
	base: "Google AI Pro",
	tiers: [
		tier("Free", null, null, PLANS, "A meaningful quota, refreshed weekly"),
		tier(
			"Google AI Pro",
			1,
			1,
			ULTRA_QUOTA,
			"Based on your specific Google AI Ultra plan, you get 5x or 20x usage quota in Gemini and Google Antigravity compared to the Google AI Pro plan.",
		),
		tier(
			"Google AI Ultra 5x",
			5,
			5,
			SUBSCRIPTIONS,
			"$99.99/ month: 5x higher usage limits vs. AI Pro",
		),
		tier(
			"Google AI Ultra 20x",
			20,
			20,
			SUBSCRIPTIONS,
			"$199.99 / month: 20x higher usage limits vs. AI Pro",
		),
	],
}
