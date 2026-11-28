import { type PlanPrice, plan } from "./types"

const SUBSCRIPTIONS = "https://gemini.google/us/subscriptions/"

/** Google's two Ultra tiers and the Pro plan they both scale from, at their stated prices. */
export const antigravity: readonly PlanPrice[] = [
	plan("Google AI Pro", 19.99, SUBSCRIPTIONS, "$19.99/ month"),
	plan(
		"Google AI Ultra 5x",
		99.99,
		SUBSCRIPTIONS,
		"$99.99/ month: 5x higher usage limits vs. AI Pro",
	),
	plan(
		"Google AI Ultra 20x",
		199.99,
		SUBSCRIPTIONS,
		"$199.99 / month: 20x higher usage limits vs. AI Pro",
	),
]
